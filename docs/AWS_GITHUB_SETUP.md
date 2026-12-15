# AWS Multi-Account Setup with GitHub Actions

This guide covers setting up a secure multi-account AWS deployment pipeline using GitHub Actions with OIDC authentication.

## Architecture Overview

```
┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐
│   Prod Account  │  │   Demo Account  │  │   Dev Account   │
│   111111111111  │  │   222222222222  │  │   333333333333  │
│                 │  │                 │  │                 │
│ tak.nz (R53)    │  │demo.tak.nz (R53)│  │dev.tak.nz (R53) │
│ [CI/CD]         │  │ [CI/CD]         │  │ [Manual only]   │
│ Production IAM  │  │ Demo IAM        │  │ Dev IAM         │
└─────────────────┘  └─────────────────┘  └─────────────────┘
         │                     │                     │
         └─────────┬───────────┘                     │
                   │                                 │
         ┌─────────────────────┐                     │
         │   GitHub Actions    │                     │
         │   OIDC Provider     │                     │
         │                     │                     │
         │ Environment: prod   │                     │
         │ Environment: demo   │                     │
         └─────────────────────┘                     │
                                                     │
                               Manual deployment ────┘
```

## 1. Route 53 DNS Setup

### 1.1 Environment Overview

Three environments are configured with DNS:
- **`tak.nz`** - Production environment (CI/CD enabled)
- **`demo.tak.nz`** - Demo environment (CI/CD enabled) 
- **`dev.tak.nz`** - Development environment (manual deployment only)

> **Note:** Only production and demo environments are configured for GitHub Actions CI/CD. The dev environment is used for manual development work.

### 1.2 Primary Domain in Production Account

In your **Production AWS Account (111111111111)**, create the main hosted zone:

```bash
# Create hosted zone for tak.nz
aws route53 create-hosted-zone \
    --name tak.nz \
    --caller-reference "tak-nz-$(date +%s)"
```

**Configure at your domain registrar:**
- Point `tak.nz` nameservers to the NS records from the Production account hosted zone
- See [AWS Documentation: Making Route 53 the DNS service](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/MigratingDNS.html)

**Enable DNSSEC for enhanced security:**
- Configure DNSSEC signing for your hosted zone to prevent DNS spoofing attacks
- See [AWS Documentation: Configuring DNSSEC signing](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/dns-configuring-dnssec.html)

### 1.3 Demo Environment in Demo Account

In your **Demo AWS Account (222222222222)**, create the demo hosted zone:

```bash
# Create hosted zone for demo.tak.nz (CI/CD enabled)
aws route53 create-hosted-zone \
    --name demo.tak.nz \
    --caller-reference "demo-tak-nz-$(date +%s)"
```

### 1.4 Dev Environment in Dev Account

In your **Dev AWS Account (333333333333)**, create the dev hosted zone:

```bash
# Create hosted zone for dev.tak.nz (manual deployment)
aws route53 create-hosted-zone \
    --name dev.tak.nz \
    --caller-reference "dev-tak-nz-$(date +%s)"
```

### 1.5 Subdomain Delegation from Production

**In Production Account**, delegate both subdomains:

```bash
# Add NS record for demo.tak.nz (pointing to Demo account)
aws route53 change-resource-record-sets \
    --hosted-zone-id Z1D633PJN98FT9 \
    --change-batch '{
        "Changes": [{
            "Action": "CREATE",
            "ResourceRecordSet": {
                "Name": "demo.tak.nz",
                "Type": "NS",
                "TTL": 300,
                "ResourceRecords": [
                    {"Value": "ns-123.awsdns-12.com"},
                    {"Value": "ns-456.awsdns-34.net"},
                    {"Value": "ns-789.awsdns-56.org"},
                    {"Value": "ns-012.awsdns-78.co.uk"}
                ]
            }
        }]
    }'

# Add NS record for dev.tak.nz (pointing to Dev account)
aws route53 change-resource-record-sets \
    --hosted-zone-id Z1D633PJN98FT9 \
    --change-batch '{
        "Changes": [{
            "Action": "CREATE",
            "ResourceRecordSet": {
                "Name": "dev.tak.nz",
                "Type": "NS",
                "TTL": 300,
                "ResourceRecords": [
                    {"Value": "ns-789.awsdns-78.com"},
                    {"Value": "ns-012.awsdns-90.net"},
                    {"Value": "ns-345.awsdns-12.org"},
                    {"Value": "ns-678.awsdns-34.co.uk"}
                ]
            }
        }]
    }'
```

> **Note:** Replace the NS values with actual nameservers from your respective Demo and Dev account hosted zones.

**Enable DNSSEC for the subdomains:**
- Configure DNSSEC signing for `demo.tak.nz` hosted zone in the Demo account
- Configure DNSSEC signing for `dev.tak.nz` hosted zone in the Dev account
- See [AWS Documentation: Configuring DNSSEC signing](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/dns-configuring-dnssec.html)

**Reference:** [AWS Documentation: Routing traffic for subdomains](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/dns-routing-traffic-for-subdomains.html)

## 2. GitHub OIDC Setup

### 2.1 Create OIDC Identity Provider (Both Accounts)

Run in **Production and Demo accounts** (not needed for Dev account since it's manual only):

```bash
aws iam create-open-id-connect-provider \
    --url https://token.actions.githubusercontent.com \
    --client-id-list sts.amazonaws.com \
    --thumbprint-list 6938fd4d98bab03faadb97b34396831e3780aea1
```

> **Note:** The thumbprint is GitHub's root certificate fingerprint used to verify OIDC token authenticity. This value may change if GitHub updates their certificate infrastructure.

### 2.2 Create IAM Roles

**Production Account - Create trust policy file and role:**

> **Note on immutable subject claims:** GitHub is rolling out a new OIDC `sub` format that includes immutable owner/repo IDs: `repo:OWNER@OWNER-ID/REPO@REPO-ID:environment:ENV`, alongside the legacy `repo:OWNER/REPO:environment:ENV`. The rollout is gradual and opt-in — **do not assume a repo sends the immutable format just because it is new.** In practice a repo may still present the legacy `sub` (e.g. TAKTeamManager, created after the cutoff, presents `repo:TAK-NZ/TAKTeamManager:environment:ENV`). Therefore **list both formats for every repo**: a legacy `repo:OWNER/REPO:...` entry AND an immutable `repo:OWNER@OWNER-ID/*@REPO-ID:...` entry. The legacy entry covers repos still on the old format; the `*@<repo-id>` entry covers repos on the new format and survives any future rename (the ID after `@` never changes). If a repo gets `Not authorized to perform sts:AssumeRoleWithWebIdentity`, check which `sub` it actually presented via CloudTrail (see Troubleshooting) and confirm a matching entry exists. See [GitHub docs: immutable subject claims](https://docs.github.com/en/actions/reference/security/oidc#immutable-subject-claims). To find a repo's immutable ID: `gh api repos/TAK-NZ/<repo> --jq '.id'`. To find the org ID: `gh api orgs/TAK-NZ --jq '.id'`.
>
> Current immutable IDs: TAK-NZ org `202459110` · base-infra `975205709` · auth-infra `975170924` · tak-infra `975286327` · CloudTAK `998677784` · media-infra `1030702028` · utils-infra `1031075351` · TAKTeamManager `1046689634`

```bash
# Create prod-github-trust-policy.json
cat > prod-github-trust-policy.json << 'EOF'
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::111111111111:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com"
        },
        "StringLike": {
          "token.actions.githubusercontent.com:sub": [
            "repo:TAK-NZ/base-infra:environment:production",
            "repo:TAK-NZ/auth-infra:environment:production",
            "repo:TAK-NZ/tak-infra:environment:production",
            "repo:TAK-NZ/CloudTAK:environment:production",
            "repo:TAK-NZ/media-infra:environment:production",
            "repo:TAK-NZ/utils-infra:environment:production",
            "repo:TAK-NZ/TAKTeamManager:environment:production",
            "repo:TAK-NZ/etl-*:environment:production",
            "repo:TAK-NZ@202459110/etl-*:environment:production",
            "repo:TAK-NZ@202459110/*@975205709:environment:production",
            "repo:TAK-NZ@202459110/*@975170924:environment:production",
            "repo:TAK-NZ@202459110/*@975286327:environment:production",
            "repo:TAK-NZ@202459110/*@998677784:environment:production",
            "repo:TAK-NZ@202459110/*@1030702028:environment:production",
            "repo:TAK-NZ@202459110/*@1031075351:environment:production",
            "repo:TAK-NZ@202459110/*@1046689634:environment:production"
          ]
        }
      }
    }
  ]
}
EOF

# Create the role
aws iam create-role \
    --role-name GitHubActions-TAK-Role \
    --assume-role-policy-document file://prod-github-trust-policy.json \
    --description "GitHub Actions role for TAK infrastructure deployment"
```

**Demo Account - Create trust policy file and role:**

> **Note on immutable subject claims:** Same dual-format approach as Production above — legacy entries are preserved for existing repos, immutable ID-pinned entries cover new repos and any future renames. See the note above the Production policy for full details and ID values.

```bash
# Create demo-github-trust-policy.json
cat > demo-github-trust-policy.json << 'EOF'
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::222222222222:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com"
        },
        "StringLike": {
          "token.actions.githubusercontent.com:sub": [
            "repo:TAK-NZ/base-infra:environment:demo",
            "repo:TAK-NZ/auth-infra:environment:demo",
            "repo:TAK-NZ/tak-infra:environment:demo",
            "repo:TAK-NZ/CloudTAK:environment:demo",
            "repo:TAK-NZ/media-infra:environment:demo",
            "repo:TAK-NZ/utils-infra:environment:demo",
            "repo:TAK-NZ/TAKTeamManager:environment:demo",
            "repo:TAK-NZ/etl-*:environment:demo",
            "repo:TAK-NZ@202459110/etl-*:environment:demo",
            "repo:TAK-NZ@202459110/*@975205709:environment:demo",
            "repo:TAK-NZ@202459110/*@975170924:environment:demo",
            "repo:TAK-NZ@202459110/*@975286327:environment:demo",
            "repo:TAK-NZ@202459110/*@998677784:environment:demo",
            "repo:TAK-NZ@202459110/*@1030702028:environment:demo",
            "repo:TAK-NZ@202459110/*@1031075351:environment:demo",
            "repo:TAK-NZ@202459110/*@1046689634:environment:demo"
          ]
        }
      }
    }
  ]
}
EOF

# Create the role
aws iam create-role \
    --role-name GitHubActions-TAK-Role \
    --assume-role-policy-document file://demo-github-trust-policy.json \
    --description "GitHub Actions role for TAK infrastructure deployment"
```

> **Note:** Replace `111111111111` and `222222222222` with your actual AWS account IDs.

**Create and attach CDK deployment permissions to both roles:**

```bash
# First, create the custom policy document
cat > tak-github-actions-policy.json << 'EOF'
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "cloudformation:*",
        "s3:*",
        "ec2:*",
        "ecs:*",
        "ecr:*",
        "route53:*",
        "acm:*",
        "kms:*",
        "rds:*",
        "elasticache:*",
        "elasticfilesystem:*",
        "elasticloadbalancing:*",
        "secretsmanager:*",
        "lambda:*",
        "logs:*",
        "events:*",
        "application-autoscaling:*",
        "servicediscovery:*",
        "ssm:GetParameter",
        "ssm:GetParameters",
        "ssm:GetParametersByPath",
        "ssm:PutParameter",
        "ssm:DeleteParameter",
        "ssm:AddTagsToResource",
        "ssm:RemoveTagsFromResource",
        "ssmmessages:CreateControlChannel",
        "ssmmessages:CreateDataChannel",
        "ssmmessages:OpenControlChannel",
        "ssmmessages:OpenDataChannel",
        "sts:GetCallerIdentity",
        "sts:AssumeRole"
      ],
      "Resource": "*"
    },
    {
      "Effect": "Allow",
      "Action": [
        "iam:CreateRole",
        "iam:DeleteRole",
        "iam:GetRole",
        "iam:UpdateRole",
        "iam:TagRole",
        "iam:UntagRole",
        "iam:CreatePolicy",
        "iam:DeletePolicy",
        "iam:GetPolicy",
        "iam:GetPolicyVersion",
        "iam:ListPolicyVersions",
        "iam:AttachRolePolicy",
        "iam:DetachRolePolicy",
        "iam:ListAttachedRolePolicies",
        "iam:CreateInstanceProfile",
        "iam:DeleteInstanceProfile",
        "iam:GetInstanceProfile",
        "iam:AddRoleToInstanceProfile",
        "iam:RemoveRoleFromInstanceProfile",
        "iam:CreateServiceLinkedRole",
        "iam:DeleteServiceLinkedRole"
      ],
      "Resource": [
        "arn:aws:iam::*:role/aws-service-role/ecs.amazonaws.com/AWSServiceRoleForECS",
        "arn:aws:iam::*:role/aws-service-role/rds.amazonaws.com/AWSServiceRoleForRDS",
        "arn:aws:iam::*:role/aws-service-role/elasticloadbalancing.amazonaws.com/AWSServiceRoleForElasticLoadBalancing",
        "arn:aws:iam::*:role/aws-service-role/application-autoscaling.amazonaws.com/AWSServiceRoleForApplicationAutoScaling_ECSService"
      ]
    },
    {
      "Effect": "Allow",
      "Action": "iam:PassRole",
      "Resource": "*",
      "Condition": {
        "StringEquals": {
          "iam:PassedToService": [
            "ecs-tasks.amazonaws.com",
            "rds.amazonaws.com",
            "lambda.amazonaws.com",
            "monitoring.rds.amazonaws.com",
            "elasticloadbalancing.amazonaws.com",
            "application-autoscaling.amazonaws.com"
          ]
        }
      }
    }
  ]
}
EOF

# Create the policy in both accounts
aws iam create-policy \
    --policy-name TAK-GitHub-Actions-Policy \
    --policy-document file://tak-github-actions-policy.json \
    --description "Comprehensive policy for TAK infrastructure deployment via GitHub Actions"

# Attach the policy to the role
aws iam attach-role-policy \
    --role-name GitHubActions-TAK-Role \
    --policy-arn arn:aws:iam::$(aws sts get-caller-identity --query Account --output text):policy/TAK-GitHub-Actions-Policy
```

> **Note:** Run these commands in both Production and Demo accounts. The policy provides least-privilege access for all TAK infrastructure components.

> **VPC Block Public Access:** BaseInfra creates `AWS::EC2::VPCBlockPublicAccessExclusion` resources for the public subnets. The `ec2:*` statement above already covers `ec2:CreateVpcBlockPublicAccessExclusion`, `ec2:DeleteVpcBlockPublicAccessExclusion` and `ec2:DescribeVpcBlockPublicAccessExclusions`. If you replace `ec2:*` with a narrower list, keep those three actions. The stack does not modify the account-level BPA options, so `ec2:ModifyVpcBlockPublicAccessOptions` is not needed.

## 3. GitHub Organization Setup (One-time Configuration)

### 3.1 Configure Organization Secrets

**Create the following organization secrets:**
- `DEMO_AWS_ACCOUNT_ID`: `222222222222`
- `DEMO_AWS_REGION`: `ap-southeast-2`
- `DEMO_AWS_ROLE_ARN`: `arn:aws:iam::222222222222:role/GitHubActions-TAK-Role`
- `PROD_AWS_ACCOUNT_ID`: `111111111111`
- `PROD_AWS_REGION`: `ap-southeast-6`
- `PROD_AWS_ROLE_ARN`: `arn:aws:iam::111111111111:role/GitHubActions-TAK-Role`

**To add organization secrets:**
1. Go to organization **Settings → Secrets and variables → Actions**
2. Click on **New organization secret**
3. Add each secret with appropriate value
4. Set repository access to either "All repositories" or select specific repositories

### 3.2 Configure Organization Variables

**Create the following organization variables:**
- `DEMO_R53_ZONE_NAME`: `demo.tak.nz`
- `DEMO_STACK_NAME`: `Demo`

**To add organization variables:**
1. Go to organization **Settings → Secrets and variables → Actions**
2. Click on **Variables** tab
3. Click on **New organization variable**
4. Add each variable with appropriate value
5. Set repository access to either "All repositories" or select specific repositories

> **Note:** Use variables (not secrets) for non-sensitive configuration like stack names and public domain names. Variables are visible in workflow logs, making debugging easier.

## 4. GitHub Repository Setup (Per-Repository Configuration)

### 4.1 Create Environments

In your GitHub repository, go to **Settings → Environments** and create:

1. **`production`** environment
   - **Protection rules:**
     - Required reviewers: Add team leads
     - Wait timer: 5 minutes
     - Deployment branches and tags: Select "Selected branches and tags"
       - Add rule: "v*" (for version tags like v1.0.0)

2. **`demo`** environment
   - **Protection rules:**
     - Deployment branches and tags: Select "Selected branches and tags"
       - Add rule: "main"

### 4.2 Branch Protection Setup

**Configure branch protection for `main`** to ensure only tested code is deployed:

1. Go to **Settings → Branches → Add rule**
2. **Branch name pattern**: `main`
3. **Enable these protections:**
   - ☑️ Require a pull request before merging
   - ☑️ Require status checks to pass before merging
     - ☑️ Require branches to be up to date before merging
     - ☑️ Status checks: Will appear after first workflow run

> **Note:** Status checks only appear in the "Add checks" list after they've run at least once. After your first PR or push triggers the "Test CDK code" workflow, you can return to branch protection settings and select it as a required status check.

This ensures all code is reviewed and tested before reaching `main`, preventing untested commits from deploying to Demo.

## 5. Breaking Change Detection

### 5.1 What is blocked

`scripts/github/validate-changeset.sh` checks a CloudFormation change set for the stack and stops the deploy if
the change set **deletes any resource** (change action `Remove`). It runs in Demo Deployment and in Production
Deployment.

In Production Deployment the script creates its own change set from the synthesized template, checks it,
deletes it, and the deploy step then runs `cdk deploy`. In Demo Deployment the deploy is split in a plan job and
an apply job (section 5.4), and the script checks the change set that the plan job made.

The change set is made from the template that the deploy step uses, with the same profile, stack name and
context. Removals of `AWS::Lambda::Version` are ignored: CDK names that resource after the function's properties,
so a new function image or code removes one Version and adds another. A Version is an immutable snapshot and
holds no data.

If CloudFormation cannot create a change set (for example when the template has no changes), the script prints
a warning in the job log and the deploy continues.

### 5.2 Accepting a deliberate delete

A delete passes only when its CloudFormation logical ID is listed in `.github/accepted-deletes.txt`. The
failing step prints the logical IDs it blocked. Add them, with a comment, in the same pull request that
removes the resource, so a reviewer sees both. Keep the entry until the change has reached Production (the
next `v*` tag), because Demo and Production can see different deletes, then remove it in a later PR.

The deploy cannot be overridden from a commit message or a workflow input. For an emergency, deploy by hand
instead of through the pipeline.

### 5.3 Implementation Requirements

**For each repository (base-infra, auth-infra, tak-infra, CloudTAK, media-infra, utils-infra, ai-infra, TAKTeamManager):**

1. `scripts/github/validate-changeset.sh` (copy it from this repository). It looks for the synthesized template in
   `cdk.out/` or `cdk/cdk.out/`.
2. `.github/accepted-deletes.txt`, empty apart from its header comment.
3. A `cdk synth` step in the workflow, before the script, with the same flags as the `cdk deploy` step.

### 5.4 Plan and apply (Demo Deployment)

Demo Deployment runs two jobs after the tests:

1. **plan:** `cdk deploy --method=prepare-change-set --change-set-name github-<run id>-<attempt>` publishes the CDK
   assets and creates the CloudFormation change set without executing it. `validate-changeset.sh <stack> <change set>`
   checks that change set. A change set with an unaccepted delete is deleted, so it cannot be executed. One that
   passes stays. The job summary lists every resource change, a separate list of IAM and security group changes,
   and the IAM statement and security group tables from `cdk diff --security-only`. When the stack is already up
   to date the plan finds nothing and the apply job is skipped.
2. **apply:** `scripts/github/execute-changeset.sh <stack> <change set>` executes exactly that change set, waits
   for the stack to settle and prints the outputs. It fails when the stack update fails or rolls back. It never runs
   `cdk deploy`, so there is no `--require-approval` flag in it.

The plan job passes `--require-approval never` to the CDK. Without a terminal the CDK would stop on any IAM or
security group change with "terminal (TTY) is not attached", and the plan executes nothing. The approval that counts
is the one in front of the apply job: required reviewers on the GitHub environment, which then see the plan first.
The `demo` environment has no reviewers, so apply starts right after plan.

CloudFormation deletes the other change sets of a stack when one is executed. A plan that was overtaken by another
deploy therefore fails with `ChangeSetNotFound` instead of applying something nobody reviewed. Run the workflow again
to get a fresh plan.

Production Deployment still deploys in one job. The AWS role trust policies only accept the `environment:production`
and `environment:demo` subjects (section 2), so a production plan job that runs outside the gated environment
needs a second environment, for example `production-plan`, and a matching entry in the trust policy.

## 6. GitHub Actions Workflows

This repository includes GitHub Actions workflows for testing and deployment:

- **cdk-test.yml**: Runs tests on pull requests, and is called by the two deployment workflows
- **demo-deploy.yml** ("Demo Deployment"): Tests, then a plan job (change set, validation, summary) and an apply job that executes that change set, on pushes to main
- **production-deploy.yml**: Deploys to production on version tags

> **Note:** Demo stays on the `dev-test` profile for the whole run. It is not switched to the prod profile and back.
> The prod profile is covered by the CDK unit tests, and by Production Deployment on a version tag. To try the prod
> profile on a live stack, deploy it by hand to a Dev or Test environment.

## 7. Security Best Practices

### 7.1 Least Privilege IAM Policies

Instead of `PowerUserAccess`, create a comprehensive policy for all TAK infrastructure layers:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "cloudformation:*",
        "s3:*",
        "iam:*",
        "ec2:*",
        "ecs:*",
        "ecr:*",
        "route53:*",
        "acm:*",
        "kms:*",
        "rds:*",
        "elasticache:*",
        "efs:*",
        "elasticloadbalancing:*",
        "secretsmanager:*",
        "lambda:*",
        "logs:*",
        "events:*",
        "application-autoscaling:*",
        "servicediscovery:*",
        "ssm:GetParameter",
        "ssm:GetParameters",
        "ssm:GetParametersByPath",
        "ssm:PutParameter",
        "ssm:DeleteParameter",
        "ssm:AddTagsToResource",
        "ssm:RemoveTagsFromResource",
        "ssmmessages:CreateControlChannel",
        "ssmmessages:CreateDataChannel",
        "ssmmessages:OpenControlChannel",
        "ssmmessages:OpenDataChannel",
        "sts:GetCallerIdentity",
        "sts:AssumeRole"
      ],
      "Resource": "*"
    }
  ]
}
```

**This policy covers all three repositories:**
- **base-infra**: VPC, ECS, S3, KMS, ACM, Route53
- **auth-infra**: RDS PostgreSQL, Redis, EFS, ALB/NLB, Secrets Manager, Lambda, ECR
- **tak-infra**: RDS PostgreSQL, EFS, NLB, Secrets Manager, ECR

**Key additions for auth-infra and tak-infra:**
- `ecr:*` - Docker image management for containerized applications
- `rds:*` - PostgreSQL Aurora clusters
- `elasticache:*` - Redis clusters (auth-infra)
- `efs:*` - Elastic File System for persistent storage
- `elasticloadbalancing:*` - Application and Network Load Balancers
- `secretsmanager:*` - Database credentials and application secrets
- `lambda:*` - LDAP token retriever functions (auth-infra)
- `logs:*` - CloudWatch logging
- `events:*` - EventBridge rules
- `application-autoscaling:*` - ECS service scaling
- `servicediscovery:*` - Service mesh capabilities

### 7.2 Environment Protection

- **Production:** Requires manual approval + 5-minute wait + version tags only
- **Demo:** Automatic deployment from `main` branch after tests pass, exercises both prod and dev-test profiles
- **Branch protection:** Requires PR reviews and passing tests before merge to `main`

### 7.3 Monitoring

BaseInfra creates a CloudTrail trail in each account it is deployed to (setting `cloudTrail.enabled`, default `true`). The trail is single-Region (the stack's Region), logs management events with `ReadWriteType: All`, has global service events off and log file validation on, and writes to an encrypted S3 bucket that is retained when the stack is deleted. The trail name is exported as `TAK-<stack>-BaseInfra-CloudTrailName`. Log retention is set by `cloudTrail.logRetentionDays` (default 90 days).

The trail must log **read** events as well as write events. The tak-infra Root CA alert is an EventBridge rule on `kms:Sign`, which is a read-only management event, and EventBridge only receives read events when a trail in the stack's Region logs management events with `ReadWriteType: All`.

**Accounts that already have a trail:** because the setting is on by default, an account that already has a suitable trail must opt out, otherwise a second copy of management events is logged and billed. This applies to accounts `814704514736` (`IsengardTrail-DO-NOT-DELETE`) and `453572736517` (`aws-elsenc-logs`), which already have a multi-Region trail with `ReadWriteType: All`:

```bash
npm run deploy:prod -- --context createCloudTrail=false
```

Or set `"cloudTrail": { "enabled": false }` for the environment in `cdk.json`. An existing trail that only logs write events, or only logs other Regions, does not trigger the tak-infra Root CA alert.

## 8. Verification

Test the setup:

1. **Demo Deployment:** Push to `main` branch → Should run the tests, validate the change set and deploy demo with the dev-test profile
2. **Production:** Create and push version tag (e.g., `git tag v2025.1 && git push origin v2025.1`) → Should require approval → Deploy after approval

### 8.1 Deployment Flow

**Main Branch Push:**
```
Push to main → Tests → Plan (change set, validation, summary) → Apply (execute change set) → Demo (dev-test profile)
```

**Version Tag Push:**
```
Tag v* → Tests → Change set validation → Production (prod profile) [requires approval]
```

**Benefits:**
- Demo is stable: it is not switched between profiles, so each push rolls the services once
- Deletes are blocked in both environments unless a reviewed pull request accepts them
- Separation: Independent workflows for demo and production deployment

**Example production deployment:**
```bash
# Tag a release for production deployment
git tag v2025.1.0
git push origin v2025.1.0
```

Monitor deployments in:
- GitHub Actions logs
- AWS CloudFormation console
- CloudTrail logs for API calls

## 9. Troubleshooting

**Common Issues:**

- **New repo gets `Not authorized to perform sts:AssumeRoleWithWebIdentity`:** Check whether the repo was created after July 15, 2026 — it will use the immutable OIDC subject format (`repo:ORG@ORG-ID/REPO@REPO-ID:environment:ENV`) instead of the legacy format. Confirm via CloudTrail: `aws cloudtrail lookup-events --lookup-attributes AttributeKey=EventName,AttributeValue=AssumeRoleWithWebIdentity` — the `Username` field shows the exact `sub` value GitHub sent. The `*@<repo-id>` entries in the trust policy cover repos by immutable ID, so if the repo's ID is already listed the trust policy is correct and the issue is elsewhere. If the repo ID is not yet listed, add a new `"repo:TAK-NZ@202459110/*@<repo-id>:environment:<env>"` entry (get the ID with `gh api repos/TAK-NZ/<repo> --jq '.id'`) and update the role with `aws iam update-assume-role-policy`.
- **OIDC Trust Policy:** Ensure exact repository name match
- **Environment Names:** Must match exactly between GitHub and IAM conditions
- **DNS Propagation:** Allow 24-48 hours for full DNS propagation
- **CDK Bootstrap:** Each account needs CDK bootstrap before first deployment
- **ECS Service-Linked Role:** First ECS deployment requires: `aws iam create-service-linked-role --aws-service-name ecs.amazonaws.com`
- **CDK Role Assumption Warnings:** Messages like "current credentials could not be used to assume 'arn:aws:iam::***:role/cdk-hnb659fds-*-role-***'" are normal. CDK tries to assume specialized roles but falls back to your main role permissions. The `sts:AssumeRole` permission in the policy eliminates these warnings.

**Useful Commands:**

```bash
# Test OIDC token locally (for debugging)
curl -H "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" \
     "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=sts.amazonaws.com"

# Verify DNS delegation
dig NS demo.tak.nz
dig NS dev.tak.nz
dig NS tak.nz
```

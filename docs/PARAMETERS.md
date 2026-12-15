# Configuration Management Guide

The TAK Base Infrastructure uses **AWS CDK context-based configuration** with centralized settings in [`cdk.json`](../cdk.json). This provides a single source of truth for all environment configurations while supporting runtime overrides.

## Quick Configuration Reference

### **Environment-Specific Deployment**
```bash
# Deploy with default configuration
npm run deploy:dev     # Development environment
npm run deploy:prod    # Production environment

# Deploy with configuration overrides
npm run deploy:dev -- --context r53ZoneName=custom.tak.nz
npm run deploy:prod -- --context vpcCidr=10.5.0.0/20
```

## Configuration System Architecture

### **Context-Based Configuration**
All configurations are stored in [`cdk.json`](../cdk.json) under the `context` section:

```json
{
  "context": {
    "dev-test": {
      "stackName": "Dev",
      "r53ZoneName": "dev.tak.nz", 
      "vpcCidr": "10.0.0.0/20",
      "networking": {
        "enableRedundantNatGateways": false,
        "createVpcEndpoints": false,
        "excludePublicSubnetsFromBpa": true
      }
    },
    "prod": {
      "stackName": "Prod",
      "r53ZoneName": "tak.nz",
      "vpcCidr": "10.1.0.0/20", 
      "networking": {
        "enableRedundantNatGateways": true,
        "createVpcEndpoints": true,
        "excludePublicSubnetsFromBpa": true
      }
    }
  }
}
```
      },
      "certificate": {
        "transparencyLoggingEnabled": false
      },
### **Environment Comparison**

| Environment | Stack Name | Description |
|-------------|------------|-------------|
| `dev-test` | `TAK-Dev-BaseInfra` | Cost-optimized development |
| `prod` | `TAK-Prod-BaseInfra` | High-availability production |

### **Key Configuration Differences**

| Setting | dev-test | prod | Impact |
|---------|----------|------|--------|
| **VPC CIDR** | `10.0.0.0/20` | `10.0.0.0/20` | Same network range |
| **NAT Gateways** | `false` (1 gateway, cost-effective) | `true` (2 gateways, redundant) | High availability |
| **VPC Endpoints** | `false` (cost savings) | `true` (security) | Private AWS access |
| **Certificate Transparency** | `true` | `true` | Security compliance |
| **Container Insights** | `false` | `true` | ECS monitoring |
| **KMS Key Rotation** | `false` | `true` | Enhanced security |
| **S3 Versioning** | `false` | `true` | Data protection |
| **Removal Policy** | `DESTROY` | `RETAIN` | Resource cleanup |

---

## **Runtime Configuration Overrides**

Use CDK's built-in `--context` flag with **flat parameter names** to override any configuration value:

### **Network Configuration**
| Parameter | Description | dev-test | prod |
|-----------|-------------|----------|------|
| `enableRedundantNatGateways` | Enable redundant NAT gateways | `false` (1 gateway) | `true` (2 gateways) |
| `createVpcEndpoints` | Enable VPC interface endpoints | `false` | `true` |
| `excludePublicSubnetsFromBpa` | Exclude the public subnets from VPC Block Public Access (see below) | `true` | `true` |
| `vpcCidr` | VPC CIDR block | `10.0.0.0/20` | `10.0.0.0/20` |

#### **VPC Block Public Access (BPA)**
This stack never changes the account-level VPC BPA setting. With `excludePublicSubnetsFromBpa=true` (the default) it creates one bidirectional BPA exclusion per public subnet, so internet-facing load balancers placed in those subnets stay reachable.

- If BPA is off in the account and Region, the exclusions have no effect.
- If BPA is on, or is enabled later, the exclusions keep the public subnets working. The private subnets are not excluded because NAT gateway and egress-only internet gateway traffic is not blocked by BPA in ingress-only mode.
- An exclusion opens both directions for the subnet, so keep security groups and network ACLs restrictive.
- Set the parameter to `false` for an environment that has no public endpoints and should stay fully blocked.
- If an exclusion for one of these subnets was created manually (console or CLI), the deployment fails. Delete it or import it into the stack first. List existing exclusions with `aws ec2 describe-vpc-block-public-access-exclusions --max-results 100 --region <region>`.

To turn on BPA in ingress-only mode for a Region (outside this stack):

```bash
aws ec2 modify-vpc-block-public-access-options \
  --internet-gateway-block-mode block-ingress \
  --region <region>
```

To check or turn it off again, use `describe-vpc-block-public-access-options` and `--internet-gateway-block-mode off`.

### **Core Configuration**
| Parameter | Description | dev-test | prod |
|-----------|-------------|----------|------|
| `stackName` | CloudFormation stack name | `Dev` | `Prod` |
| `r53ZoneName` | Route 53 hosted zone | `dev.tak.nz` | `tak.nz` |

### **Certificate Configuration**
| Parameter | Description | dev-test | prod |
|-----------|-------------|----------|------|
| `transparencyLoggingEnabled` | Certificate transparency logging | `true` | `true` |

### **General Configuration**
| Parameter | Description | dev-test | prod |
|-----------|-------------|----------|------|
| `removalPolicy` | Resource cleanup policy | `DESTROY` | `RETAIN` |
| `enableDetailedLogging` | CloudWatch detailed logging | `true` | `true` |
| `enableContainerInsights` | ECS container insights | `false` | `true` |

### **KMS Configuration**
| Parameter | Description | dev-test | prod |
|-----------|-------------|----------|------|
| `enableKeyRotation` | Automatic key rotation | `false` | `true` |

### **S3 Configuration**
| Parameter | Description | dev-test | prod |
|-----------|-------------|----------|------|
| `enableVersioning` | S3 bucket versioning | `false` | `true` |
| `elbLogsRetentionDays` | ELB access logs retention period | `30` | `30` |
| `lifecycleRules` | S3 lifecycle management | `true` | `true` |

### **CloudTrail Configuration**
| Parameter | Description | dev-test | prod |
|-----------|-------------|----------|------|
| `createCloudTrail` | Create the management events trail (read and write). Set to `false` if the account already has a trail that logs read events in this Region | `true` | `true` |

The log retention (`cloudTrail.logRetentionDays`, default `90`) is set in `cdk.json`.

### **VPC Flow Logs Configuration**

| Parameter | Description | dev-test | prod |
|-----------|-------------|----------|------|
| `flowLogsDestinationBucketArn` | S3 bucket that receives the flow logs, as `arn:aws:s3:::<bucket>` with an optional `/<prefix>`. Unset means no flow logs | unset | unset (warning) |
| `flowLogsMaxAggregationInterval` | Seconds over which a flow record is aggregated: `60` or `600` | `600` | `600` |

The stack never creates the bucket. In production it is the central log archive of the landing zone (see [Landing Zone Requirement](LANDING_ZONE.md)), which also decides retention, encryption and who can read the logs. When no destination is set in a production deploy, the synth prints a warning and creates no flow log. The same values can be set in `cdk.json` under `vpcFlowLogs.destinationBucketArn` and `vpcFlowLogs.maxAggregationInterval`. A command line value overrides `cdk.json`, and an empty value clears it.

All traffic is logged. Besides the default fields each record has `vpc-id`, `subnet-id`, `tcp-flags`, `type`, `pkt-srcaddr`, `pkt-dstaddr`, `az-id`, `flow-direction`, `traffic-path` and `reject-reason`. With VPC Block Public Access on, traffic it drops shows `reject-reason` `BPA`.

The bucket owner must allow log delivery to write to it. CloudFormation rejects the flow log when it can't, so a missing policy fails the deploy. The policy AWS documents for flow logs delivered to S3 (replace the placeholders, and use the prefix in the resource if the ARN has one):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AWSLogDeliveryWrite",
      "Effect": "Allow",
      "Principal": { "Service": "delivery.logs.amazonaws.com" },
      "Action": "s3:PutObject",
      "Resource": "arn:aws:s3:::<bucket>/AWSLogs/<account-id>/*",
      "Condition": {
        "StringEquals": { "s3:x-amz-acl": "bucket-owner-full-control", "aws:SourceAccount": "<account-id>" },
        "ArnLike": { "aws:SourceArn": "arn:aws:logs:<region>:<account-id>:*" }
      }
    },
    {
      "Sid": "AWSLogDeliveryAclCheck",
      "Effect": "Allow",
      "Principal": { "Service": "delivery.logs.amazonaws.com" },
      "Action": "s3:GetBucketAcl",
      "Resource": "arn:aws:s3:::<bucket>",
      "Condition": {
        "StringEquals": { "aws:SourceAccount": "<account-id>" },
        "ArnLike": { "aws:SourceArn": "arn:aws:logs:<region>:<account-id>:*" }
      }
    }
  ]
}
```

To try flow logs in an account without a landing zone, create a bucket in that account, attach this policy and deploy with `--context flowLogsDestinationBucketArn=arn:aws:s3:::<bucket>`.

---

## **Security Considerations**

### **Network Security**
- **Private Subnets**: All compute resources deployed in private subnets
- **NAT Gateways**: Controlled internet access from private subnets
  - **dev-test**: 1 NAT Gateway (cost-effective, single AZ)
  - **prod**: 2 NAT Gateways (high availability, multi-AZ)
- **VPC Endpoints**: Private connectivity to AWS services (production)
- **Security Groups**: Restrictive access controls throughout

### **Data Security**
- **KMS Encryption**: All data encrypted with customer-managed keys
- **S3 Bucket Security**: Block all public access, enforce SSL

### **Access Control**
- **IAM Policies**: Least-privilege access patterns
- **Service-Linked Roles**: Proper ECS service permissions
- **Resource Policies**: Restrictive resource-level access

---

## **Cost Optimization**

### **Development Environment Optimizations**
- **Single NAT Gateway**: Uses 1 NAT gateway vs 2 in production
- **No VPC Endpoints**: Eliminates interface endpoint costs
- **Container Insights Disabled**: Reduces CloudWatch costs

### **Production Environment Features**
- **High Availability**: Dual NAT gateways across AZs
- **Private AWS Access**: VPC endpoints for S3, ECR, KMS, Secrets Manager, CloudWatch
- **Enhanced Security**: Key rotation, vulnerability scanning, versioning
- **Monitoring**: Container insights and detailed logging

---

## **Troubleshooting Configuration**

### **Common Configuration Issues**

#### **Invalid VPC CIDR**
```
Error: Invalid CIDR block format
```
**Solution**: Ensure CIDR uses valid format (e.g., `10.0.0.0/20`)

#### **Missing Route 53 Zone**
```
Error: Cannot find hosted zone
```
**Solution**: Verify the `r53ZoneName` matches an existing public hosted zone

#### **Boolean Value Errors**
```
Error: Expected boolean value
```
**Solution**: Use lowercase `true`/`false` (not `True`/`False`)

### **Configuration Validation**
```bash
# Preview configuration before deployment
npm run synth:dev
npm run synth:prod

# Validate specific overrides
npm run synth:dev -- --context dev-test.vpcCidr=10.5.0.0/20
```
```bash
# Custom domain
npm run deploy:dev -- --context r53ZoneName=custom.tak.nz
npm run deploy:prod -- --context r53ZoneName=enterprise.example.com

# Custom VPC CIDR  
npm run deploy:dev -- --context vpcCidr=10.5.0.0/20
npm run deploy:prod -- --context vpcCidr=10.1.0.0/20

# Enable/disable redundant NAT gateways
npm run deploy:dev -- --context enableRedundantNatGateways=true
npm run deploy:prod -- --context enableRedundantNatGateways=false

# Enable/disable VPC endpoints
npm run deploy:dev -- --context createVpcEndpoints=true
npm run deploy:prod -- --context createVpcEndpoints=false

# Disable the VPC Block Public Access exclusions for the public subnets
npm run deploy:dev -- --context excludePublicSubnetsFromBpa=false
```

### **Resource Configuration**
```bash
# S3 and KMS settings
npm run deploy:prod -- \
  --context enableVersioning=false \
  --context enableKeyRotation=false

# ELB logs retention (7 days for cost savings)
npm run deploy:dev -- --context elbLogsRetentionDays=7

# Certificate settings
npm run deploy:dev -- --context transparencyLoggingEnabled=false

# Skip the CloudTrail trail (account already has one)
npm run deploy:prod -- --context createCloudTrail=false

# Send VPC flow logs to the log archive bucket (landing zone)
npm run deploy:prod -- --context flowLogsDestinationBucketArn=arn:aws:s3:::<bucket>/vpc-flow-logs
```

### **Override Syntax Rules**
- Use **flat parameter names** (no dot notation): `parameter=value`
- **Command-line context always takes precedence** over `cdk.json` values
- Can override **any configuration property** defined in the environment config
- Boolean values: `true`/`false` (not `True`/`False`)
- Numeric values: Raw numbers (not quoted)

---

## **Stack Naming and Tagging**

### **Stack Names**
- **dev-test**: `TAK-Dev-BaseInfra`  
- **prod**: `TAK-Prod-BaseInfra`

### **Custom Stack Names**
```bash
# Results in "TAK-Staging-BaseInfra"
npm run deploy:prod -- --context stackName=Staging

# Results in "TAK-FeatureBranch-BaseInfra"  
npm run deploy:dev -- --context stackName=FeatureBranch
```

### **Resource Tagging**
All AWS resources are automatically tagged with:
- **Project**: "TAK.NZ" (from `tak-defaults.project` or `tak-project` override)
- **Component**: "BaseInfra" (from `tak-defaults.component` or `tak-component` override)
- **Environment**: The environment name (from `stackName`)
- **ManagedBy**: "CDK"

### **Project Configuration Overrides**
The project metadata can be overridden using individual context parameters:

```bash
# Override project name for custom branding
npm run deploy:dev -- --context tak-project="Custom TAK Project"

# Override component name (useful for custom deployments)
npm run deploy:dev -- --context tak-component="CustomBaseInfra"

# Override region for tagging purposes
npm run deploy:dev -- --context tak-region="us-east-1"
```

#### **Project Context Parameters**
| Parameter | Description | Default | Example Override |
|-----------|-------------|---------|------------------|
| `tak-project` | Project name for resource tagging | `TAK.NZ` | `"Enterprise TAK"` |
| `tak-component` | Component name for resource tagging | `BaseInfra` | `"CustomBaseInfra"` |
| `tak-region` | Region identifier for tagging | `ap-southeast-2` | `"us-west-2"` |

---

## **Complete Configuration Reference**

### **Core Settings**
| Parameter | Description | dev-test | prod |
|-----------|-------------|----------|------|
| `stackName` | CloudFormation stack name | `Dev` | `Prod` |
| `r53ZoneName` | Route 53 hosted zone | `dev.tak.nz` | `tak.nz` |
| `vpcCidr` | VPC CIDR block | `10.0.0.0/20` | `10.0.0.0/20` |

### **Networking Configuration**
| Parameter | Description | dev-test | prod |
|-----------|-------------|----------|------|
| `networking.enableRedundantNatGateways` | Enable redundant NAT gateways | `false` (1 NAT Gateway) | `true` (2 NAT Gateways) |
| `networking.createVpcEndpoints` | Enable VPC interface endpoints | `false` | `true` |
| `networking.excludePublicSubnetsFromBpa` | Exclude the public subnets from VPC Block Public Access | `true` | `true` |

### **Certificate Configuration**
| Parameter | Description | dev-test | prod |
|-----------|-------------|----------|------|
| `certificate.transparencyLoggingEnabled` | Certificate transparency logging | `true` | `true` |
- `general.removalPolicy`: CloudFormation removal policy (DESTROY/RETAIN)
- `general.enableContainerInsights`: ECS Container Insights
- `general.enableDetailedLogging`: Detailed CloudWatch logging

### Security Configuration
- `kms.enableKeyRotation`: Automatic KMS key rotation
- `s3.enableVersioning`: S3 bucket versioning

### VPC Flow Logs Configuration
- `vpcFlowLogs.destinationBucketArn`: S3 bucket ARN for the flow logs (default unset, no flow logs; override with `--context flowLogsDestinationBucketArn=<arn>`)
- `vpcFlowLogs.maxAggregationInterval`: `60` or `600` seconds (default `600`; override with `--context flowLogsMaxAggregationInterval=60`)

### CloudTrail Configuration
- `cloudTrail.enabled`: Create the management events trail (default `true`, override with `--context createCloudTrail=false`)
- `cloudTrail.logRetentionDays`: Days to keep trail logs in S3 (default `90`)

## 📋 Deployment Examples

### Basic Deployments
```bash
# Development environment
npx cdk deploy --context env=dev-test

# Production environment
npx cdk deploy --context env=prod
```

### Advanced Deployments
```bash
# Production with custom domain
npx cdk deploy --context env=prod --context r53ZoneName=company.com

# Development with production-like networking
npx cdk deploy --context env=dev-test \
  --context networking.enableRedundantNatGateways=true \
  --context networking.createVpcEndpoints=true

# Custom environment for feature testing
npx cdk deploy --context env=dev-test \
  --context stackName=FeatureX \
  --context r53ZoneName=feature.tak.nz
```

## Required Environment Variables

```bash
# Set AWS credentials and region
export CDK_DEFAULT_ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
export CDK_DEFAULT_REGION=$(aws configure get region || echo "ap-southeast-2")

# Deploy with environment variables set
npx cdk deploy --context env=prod
```

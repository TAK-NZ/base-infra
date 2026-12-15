# AWS Landing Zone Requirement for Production

**Production must be deployed into an AWS landing zone.** A landing zone is a multi-account AWS Organizations setup with guard rails, central logging and central identity, for example one built with AWS Control Tower or an equivalent. This stack builds the network, key, registry, storage and DNS layer of one environment. It does not build organisation-wide controls, and it relies on the landing zone for them.

Development, Test and Demo environments do not need a landing zone. They run in standalone accounts, and every setting described below keeps working there.

---

## What the landing zone must provide

| Area | Requirement |
|---|---|
| Accounts | Separate accounts for production, non-production, central log archive and security tooling. A dedicated account for the Root CA keys when the PKI layer uses one. No workloads in the management account. |
| Region | `ap-southeast-6` (Auckland) enabled in every account, since it is an opt-in Region. A service control policy (SCP) that allows only that Region, with an exception list for global services. |
| Audit trail | An organisation CloudTrail trail with all Regions, global service events, management events (read and write), KMS encryption and log file validation. It delivers to the log archive account, with retention set by the operating agency. |
| Detective services | AWS Config, Amazon GuardDuty, AWS Security Hub and IAM Access Analyzer enabled for every account, with findings collected in the security tooling account. |
| Guard rails (SCPs) | Deny changes to the organisation trail. Deny changes to the VPC Block Public Access options and to KMS key policies and key deletion, except for the pipeline deploy role. Deny IAM users and long-lived access keys. |
| Human access | AWS IAM Identity Center for people, with read-only default permission sets and time-limited elevation. Break-glass identities with hardware MFA. |
| Deployment access | A GitHub OIDC identity provider in each account and deploy roles trusted for this repository and environment. See [AWS & GitHub Setup](AWS_GITHUB_SETUP.md). |
| Flow log destination | An S3 bucket in the log archive account that accepts VPC flow logs from the production account (bucket policy for `delivery.logs.amazonaws.com`, see [Configuration Guide](PARAMETERS.md#vpc-flow-logs-configuration)), with retention and encryption set by the operating agency. Its ARN goes into `vpcFlowLogs.destinationBucketArn`. |
| Account baseline | VPC Block Public Access turned on in ingress-only mode. An AWS Backup policy and an isolated vault for production data. |

Items that depend on the operating agency's choices, such as log retention and which SIEM receives the logs, are theirs to set. They are not defaults of this repository.

---

## What this stack provides itself

| Resource | Behaviour |
|---|---|
| VPC, subnets, NAT, endpoints | Created per environment. Public subnets get one VPC Block Public Access exclusion each (`networking.excludePublicSubnetsFromBpa`), so internet-facing load balancers stay reachable. The stack never changes the account-level setting. |
| KMS key, ECR repositories, S3 buckets | Created per environment, encrypted with the stack's key. |
| Route 53 and ACM | The hosted zone lookup and the certificates for the environment. |
| VPC flow logs | Created when `vpcFlowLogs.destinationBucketArn` is set, delivered to that bucket. The stack creates no bucket of its own, and a production deploy without a destination prints a warning. |
| CloudTrail trail | An optional per-stack trail for management events (`createCloudTrail`, default `true`). |

---

## Settings to use inside a landing zone

- **Organisation trail already present:** deploy with `--context createCloudTrail=false`, so the stack does not create a second trail. A service control policy that denies CloudTrail changes would block the stack's own trail anyway. The trail must log management events for reads as well as writes, because downstream alarms use read events such as `kms:Sign`.
- **Flow logs:** deploy with `--context flowLogsDestinationBucketArn=arn:aws:s3:::<log archive bucket>/<prefix>` (or set `vpcFlowLogs.destinationBucketArn` in `cdk.json`). The log archive bucket must accept delivery before the deploy, or CloudFormation rejects the flow log.
- **Pipeline role exemption:** the deploy role needs an exception in the SCPs that protect VPC Block Public Access options, KMS key policies and key deletion, because the stack creates the BPA exclusions and the KMS key.
- **Region:** deploy with the Region set to `ap-southeast-6`. Resource names include the Region, so changing it creates new resources.
- **Lookups:** the stack looks up the hosted zone and the availability zones of the target account. The account must be able to read them.

---

## Checking an environment against this page

1. Confirm `ap-southeast-6` is enabled and the Region SCP is attached to the account's organisational unit.
2. Confirm the organisation trail is delivering to the log archive account, including read events.
3. Confirm Config, GuardDuty and Security Hub report for the account, and that the log archive bucket accepts VPC flow logs from it.
4. Deploy first to a non-production account in the same organisational unit, so any SCP refusal shows up before production.
5. After the production deploy, confirm the stack outputs exist (see [Deployment Guide](DEPLOYMENT_GUIDE.md)) before deploying the layers above this one.

---

## Related documents

- [AWS & GitHub Setup](AWS_GITHUB_SETUP.md): accounts, OIDC and deploy roles
- [Deployment Guide](DEPLOYMENT_GUIDE.md): commands and environments
- [Configuration Guide](PARAMETERS.md): every setting, including `createCloudTrail` and the BPA exclusions

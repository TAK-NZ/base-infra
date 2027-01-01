# CHANGELOG

## Emoji Cheatsheet
- :pencil2: doc updates
- :bug: when fixing a bug
- :rocket: when making general improvements
- :white_check_mark: when adding tests
- :arrow_up: when upgrading dependencies
- :tada: when adding new features

## Version History

### Pending Release
- :arrow_up: Upgrade `aws-cdk-lib` 2.279.0 to 2.280.0 and the `aws-cdk` CLI 2.1149.0 to 2.1153.0 (`constructs` is already latest at 10.8.1)
- :arrow_up: Both Lambda functions in the stack move from Node.js 24 to Node.js 26. CDK generates them (restrict default security group, and S3 auto-delete objects in `dev-test`) and takes their runtime from `aws-cdk-lib`
- :rocket: Replace the deprecated `Role#addToPolicy` with `addToPrincipalPolicy`. The templates do not change
- :arrow_up: Update `semver` and `minimatch` in `package-lock.json` for GHSA-rfgr-cjwv-66j6 and GHSA-p9q2-3w37-w9wr in the Jest tree
- :bug: Restore `.npmrc` with `audit-level=critical`. `aws-cdk-lib` 2.280.0 bundles `minimatch` 11.0.22 (GHSA-p9q2-3w37-w9wr, moderate), which no override can change; `npm audit` still lists it but exits 0
- :rocket: `Test CDK code` also runs when a draft pull request is marked ready for review. It skips drafts, and `build-test` is a required check that a skipped job satisfies, so a pull request opened as a draft could be merged without the CDK tests having run unless a commit was pushed after it was marked ready. The `pull_request` trigger now lists `ready_for_review`.
- :rocket: Split Demo Deployment into a plan job and an apply job. The plan job makes the CloudFormation change set with `cdk deploy --method=prepare-change-set`, blocks resource deletes that are not in `.github/accepted-deletes.txt`, and writes the resource changes and the IAM and security group changes to the job summary. The apply job executes exactly that change set with the new `scripts/github/execute-changeset.sh` and never runs `cdk deploy`. A run with no changes skips apply. Production Deployment is unchanged. This is the rehearsal for the same split in production, where a reviewer on the `production` environment will see the plan before approving
- :rocket: `validate-changeset.sh` accepts an existing change set name as a second argument and checks that one instead of creating its own. A change set that passes is kept, one that fails is deleted. Without the argument it behaves as before. Add `scripts/github/summarize-changeset.sh` (Markdown summary of a change set)
- :pencil2: Document the plan and apply flow in `docs/AWS_GITHUB_SETUP.md` section 5.4, and why Production Deployment needs a second environment and a trust policy entry before it can use it
- :tada: Add VPC flow logs for all traffic, delivered to an S3 bucket the stack does not own, normally the landing zone's log archive. They are created only when `vpcFlowLogs.destinationBucketArn` is set (`--context flowLogsDestinationBucketArn=<bucket ARN>`); a production deploy without it prints a warning and records no flow logs. Records add `vpc-id`, `subnet-id`, `tcp-flags`, `type`, `pkt-srcaddr`, `pkt-dstaddr`, `az-id`, `flow-direction`, `traffic-path` and `reject-reason` (`BPA` when VPC Block Public Access drops traffic). `vpcFlowLogs.maxAggregationInterval` (`60` or `600`, default `600`) sets the aggregation interval. The change adds one resource and leaves every existing resource and export unchanged
- :pencil2: Document the flow log settings and the delivery bucket policy in `docs/PARAMETERS.md`, and the flow log destination as a landing zone requirement in `docs/LANDING_ZONE.md`
- :white_check_mark: Add flow log tests: resource and format, unset and invalid values, the prod warning, overrides, and that existing resources stay unchanged
- :pencil2: Add `docs/LANDING_ZONE.md`: production must be deployed into an AWS landing zone. It lists what the landing zone provides, what this stack provides itself and the settings to use inside one (`createCloudTrail=false` with an organisation trail, a pipeline role exemption in the SCPs, Region `ap-southeast-6`). Development, Test and Demo do not need one. Link it from `README.md` and `docs/DEPLOYMENT_GUIDE.md`
- :arrow_up: Update `aws-cdk-lib` 2.278.0 to 2.279.0. It bundles `minimatch` 11.0.12, which clears GHSA-3924-r96c-gp9w (Dependabot alert 44) and the two low `npm audit` findings from the bundled 11.0.9 copy. Remove `.npmrc` (`audit-level=critical`), which existed only for that finding, so `npm audit` fails on any severity again
- :pencil2: Reword the notes on the change-set check, the override and the emergency path in `docs/AWS_GITHUB_SETUP.md` section 5, and the changelog entries for the Demo Deployment change
- :arrow_up: `aws-cdk-lib` 2.278.0 and `aws-cdk` 2.1149.0 are already the latest releases, so they stay. Update `cross-spawn` 7.0.6 to 7.1.2 (critical advisories GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh and GHSA-w3gc-668g-rf8f, a dev-only dependency of jest) and `minimatch` 11.0.9 to 11.0.10 (GHSA-3924-r96c-gp9w) in `package-lock.json`. Nothing else in the lock file changes
- :rocket: Add `.npmrc` with `audit-level=critical`, as in the other TAK-NZ CDK repositories. `npm audit` now exits 0. The two low findings that remain come from the `minimatch` 11.0.9 copy bundled inside `aws-cdk-lib`, which npm overrides cannot change; the file says why and when to check again
- :pencil2: Remove `DEMO_TEST_DURATION` from `docs/AWS_GITHUB_SETUP.md` section 3.2. No workflow uses it any more, and the organization variable is deleted
- :rocket: Replace the Demo Testing Pipeline with a plain Demo Deployment. Demo stays on the `dev-test` profile and is no longer switched to the prod profile and back on every push to main. Removes the revert step, the `DEMO_TEST_DURATION` wait and the placeholder test
- :rocket: Rebuild the change-set validation. `validate-changeset.sh` now takes the template that `cdk synth` wrote, blocks any resource delete (change action `Remove`), and ignores removals of `AWS::Lambda::Version`
- :tada: Add `.github/accepted-deletes.txt`. A delete passes only when its logical ID is listed there, through a reviewed pull request
- :rocket: Remove the `[force-deploy]` commit message override and the `force_deploy` dispatch input. The deploy workflows no longer read the commit message
- :rocket: Remove `scripts/github/check-breaking-changes.sh` and its workflow step. The change-set check replaces it
- :rocket: Production Deployment synthesizes the prod template before validating the change set
- :rocket: Stop running the CDK tests on every push to main as their own workflow. They still run on pull requests and inside the deployment workflows
- :pencil2: Update `docs/AWS_GITHUB_SETUP.md` sections 5, 6 and 8
- :tada: Add VPC Block Public Access (BPA) exclusions for the public subnets, so internet-facing load balancers stay reachable if account-level BPA is on or is enabled later. One `allow-bidirectional` exclusion is created per public subnet; private subnets are not excluded. The stack does not change the account-level BPA setting
- :tada: Add the `networking.excludePublicSubnetsFromBpa` setting (default `true`) and the `--context excludePublicSubnetsFromBpa=false` override. An existing manual exclusion on a public subnet must be deleted or imported before the first deploy
- :pencil2: Update `docs/PARAMETERS.md`, `docs/DEPLOYMENT_GUIDE.md`, `docs/ARCHITECTURE.md` and `docs/AWS_GITHUB_SETUP.md` for VPC BPA
- :white_check_mark: Add BPA exclusion and context override tests
- :tada: Add an optional CloudTrail trail for management events (read and write), created by BaseInfra and on by default (#101). The trail is single-Region, has global service events off and log file validation on, and writes to a new SSE-S3 encrypted log bucket that is retained on stack deletion (retention set by `cloudTrail.logRetentionDays`, default 90 days). The trail name is exported as `TAK-<stack>-BaseInfra-CloudTrailName`. This trail is what lets the tak-infra Root CA alert see `kms:Sign` read events
- :tada: Add the `cloudTrail.enabled` setting and the `--context createCloudTrail=false` override. **Because the trail is on by default, accounts that already have a trail (e.g. 814704514736 and 453572736517) must set `createCloudTrail=false`**. An existing trail that only logs write events, or only other Regions, does not trigger the tak-infra Root CA alert
- :pencil2: Update `docs/AWS_GITHUB_SETUP.md` section 7.3 and `docs/PARAMETERS.md` for the CloudTrail setting
- :white_check_mark: Add CloudTrail construct, export and opt-out tests
- :arrow_up: Upgrade aws-cdk-lib to 2.278.0 and aws-cdk CLI to 2.1149.0. The bundled `minimatch` fix (aws/aws-cdk#39595) is included, so `npm audit` reports 0 vulnerabilities and the `.npmrc` `audit-level=critical` suppression is removed
- :arrow_up: Upgrade aws-cdk-lib to 2.277.0 and aws-cdk CLI to 2.1148.1 (constructs already latest at 10.8.1)
- :bug: Add `minimatch` ^11.0.1 and `glob` ^14.0.2 overrides to resolve `npm audit` findings in the Jest tree. Two moderate findings remain from the `minimatch` bundled inside `aws-cdk-lib` until a release includes aws/aws-cdk#39595
- :bug: Restore `.npmrc` with `audit-level=critical` and a note on the remaining bundled `minimatch` finding (GHSA-g3hv-75wg-m249), matching auth-infra, tak-infra and utils-infra
- :bug: Fix ELB logs bucket policy failing with `Invalid principal in policy` in opt-in regions such as `ap-southeast-6` (#97). Grant only the deployment region's legacy ELB account (none for regions launched after August 2022) and scope log writes to `AWSLogs/<account-id>/*`
- :white_check_mark: Update ELB bucket policy tests to cover legacy, GovCloud and `ap-southeast-6` regions
- :arrow_up: Upgrade dev dependencies jest to 30.5.2 and @types/jest to 30.0.0 to resolve `npm audit` findings
- :bug: Add `js-yaml` ^4.1.1 override to remove vulnerable `sprintf-js` from the Jest tree; remove `.npmrc` `audit-level=critical` suppression
- :pencil2: Update the licence notice in the README


### v1.0.0

- :rocket: Initial Release using AWS CDK

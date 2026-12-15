/**
 * Configuration interface for BaseInfra stack template
 * This makes the stack reusable across different projects and environments
 */

/**
 * Context-based configuration interface matching cdk.context.json structure
 * This is used directly by the stack without complex transformations
 */
/**
 * VPC flow logs go to an S3 bucket owned by someone else (the log archive of
 * the landing zone). Flow logs are created only when destinationBucketArn is set.
 */
export interface VpcFlowLogsConfig {
  /** S3 bucket ARN, with an optional /<prefix>. Unset means no flow logs. */
  destinationBucketArn?: string;
  /** Seconds to aggregate a flow record: 60 or 600 (default 600). */
  maxAggregationInterval?: number;
}
export interface ContextEnvironmentConfig {
  stackName: string;
  r53ZoneName: string;
  vpcCidr?: string;
  networking: {
    enableRedundantNatGateways: boolean;
    createVpcEndpoints: boolean;
    /** Exclude the public subnets from VPC Block Public Access. Treated as true when omitted. */
    excludePublicSubnetsFromBpa?: boolean;
  };
  certificate: {
    transparencyLoggingEnabled: boolean;
  };
  general: {
    removalPolicy: string;
  };
  kms: {
    enableKeyRotation: boolean;
  };
  s3: {
    enableVersioning: boolean;
    elbLogsRetentionDays: number;
  };
  ecr: {
    imageRetentionCount: number;
    scanOnPush: boolean;
  };
  cloudTrail: {
    enabled: boolean;
    logRetentionDays: number;
  };
  /** Optional. Treated as unset (no flow logs) when omitted. */
  vpcFlowLogs?: VpcFlowLogsConfig;
}

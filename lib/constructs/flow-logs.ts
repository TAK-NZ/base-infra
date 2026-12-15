import { Construct } from 'constructs';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { VpcFlowLogsConfig } from '../stack-config';

/**
 * Fields recorded for every flow, in this order. The first 14 are the default
 * format. The rest add what an incident responder needs:
 *  - vpc-id, subnet-id, az-id: where the flow happened
 *  - tcp-flags: connection attempts (SYN) versus established traffic
 *  - type: IPv4 or IPv6
 *  - pkt-srcaddr, pkt-dstaddr: original addresses behind a NAT gateway or load balancer
 *  - flow-direction, traffic-path: ingress or egress, and how egress left the VPC
 *  - reject-reason: BPA when VPC Block Public Access dropped the traffic
 */
export const FLOW_LOG_FIELDS = [
  'version', 'account-id', 'interface-id', 'srcaddr', 'dstaddr', 'srcport', 'dstport',
  'protocol', 'packets', 'bytes', 'start', 'end', 'action', 'log-status',
  'vpc-id', 'subnet-id', 'tcp-flags', 'type', 'pkt-srcaddr', 'pkt-dstaddr',
  'az-id', 'flow-direction', 'traffic-path', 'reject-reason',
] as const;

export const DEFAULT_FLOW_LOG_INTERVAL_SECONDS = 600;
const VALID_INTERVALS = [60, 600];
// arn:<partition>:s3:::<bucket> with an optional /<key prefix>
const BUCKET_ARN_PATTERN = /^arn:aws[a-z-]*:s3:::([a-z0-9][a-z0-9.-]{1,61}[a-z0-9])(?:\/(.+))?$/;

/**
 * Sends VPC flow logs (all traffic) to an S3 bucket that this stack does not
 * own, normally the central log archive of the landing zone. The bucket policy
 * that lets log delivery write to it belongs to whoever owns the bucket.
 * CloudFormation rejects the flow log when delivery to the bucket is refused,
 * so a missing policy fails the deploy instead of going unnoticed.
 *
 * The stack creates no bucket: retention, encryption and access to the logs are
 * decided where the bucket lives.
 */
export function createVpcFlowLogs(scope: Construct, vpc: ec2.IVpc, config: VpcFlowLogsConfig): ec2.FlowLog {
  const destinationArn = config.destinationBucketArn ?? '';
  const match = BUCKET_ARN_PATTERN.exec(destinationArn);
  if (!match) {
    throw new Error(
      `vpcFlowLogs destination '${destinationArn}' is not an S3 bucket ARN ` +
      `(expected arn:aws:s3:::<bucket> with an optional /<prefix>)`
    );
  }
  const [, bucketName, keyPrefix] = match;
  const interval = Number(config.maxAggregationInterval ?? DEFAULT_FLOW_LOG_INTERVAL_SECONDS);
  if (!VALID_INTERVALS.includes(interval)) {
    throw new Error(`vpcFlowLogs maxAggregationInterval must be 60 or 600 seconds, got '${config.maxAggregationInterval}'`);
  }

  const bucket = s3.Bucket.fromBucketName(scope, 'FlowLogsDestinationBucket', bucketName);
  return new ec2.FlowLog(scope, 'VpcFlowLog', {
    resourceType: ec2.FlowLogResourceType.fromVpc(vpc),
    destination: ec2.FlowLogDestination.toS3(bucket, keyPrefix),
    trafficType: ec2.FlowLogTrafficType.ALL,
    maxAggregationInterval: interval === 60
      ? ec2.FlowLogMaxAggregationInterval.ONE_MINUTE
      : ec2.FlowLogMaxAggregationInterval.TEN_MINUTES,
    logFormat: FLOW_LOG_FIELDS.map(field => ec2.LogFormat.custom(`\${${field}}`)),
  });
}

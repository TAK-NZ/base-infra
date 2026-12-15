import { Annotations, Match, Template } from 'aws-cdk-lib/assertions';
import { BaseInfraStack } from '../lib/base-infra-stack';
import { applyContextOverrides } from '../lib/utils/context-overrides';
import { FLOW_LOG_FIELDS } from '../lib/constructs/flow-logs';
import { createTestApp } from './utils';

const ARCHIVE_ARN = 'arn:aws:s3:::central-log-archive';
// The stack builds the ARN with the partition of the target Region
const destination = (path: string) => ({ 'Fn::Join': ['', ['arn:', { Ref: 'AWS::Partition' }, `:s3:::${path}`]] });

function build(envName: 'dev-test' | 'prod', contextOverrides?: Record<string, unknown>, configure?: (config: any) => void) {
  const app = createTestApp();
  Object.entries(contextOverrides ?? {}).forEach(([key, value]) => app.node.setContext(key, value));
  const envConfig = applyContextOverrides(app, JSON.parse(JSON.stringify(app.node.tryGetContext(envName))));
  configure?.(envConfig);
  const stack = new BaseInfraStack(app, 'TestStack', {
    environment: envName,
    envConfig,
    env: { account: '123456789012', region: 'ap-southeast-2' }
  });
  return { stack, template: Template.fromStack(stack) };
}

describe('VPC flow logs', () => {
  describe('when no destination is set', () => {
    it.each(['dev-test', 'prod'] as const)('creates no flow log in %s', (envName) => {
      const { template } = build(envName);
      template.resourceCountIs('AWS::EC2::FlowLog', 0);
    });

    it('creates no bucket of its own', () => {
      const withBucket = build('prod', { flowLogsDestinationBucketArn: ARCHIVE_ARN }).template;
      const without = build('prod').template;
      expect(Object.keys(withBucket.findResources('AWS::S3::Bucket'))).toEqual(Object.keys(without.findResources('AWS::S3::Bucket')));
    });

    it('warns in prod only', () => {
      const prod = Annotations.fromStack(build('prod').stack);
      prod.hasWarning('*', Match.stringLikeRegexp('No VPC flow log destination is set'));
      const dev = Annotations.fromStack(build('dev-test').stack);
      dev.hasNoWarning('*', Match.stringLikeRegexp('No VPC flow log destination is set'));
    });

    it('treats an empty command line value as not set', () => {
      const { template } = build('prod', { flowLogsDestinationBucketArn: '' });
      template.resourceCountIs('AWS::EC2::FlowLog', 0);
    });
  });

  describe('when a destination bucket ARN is set', () => {
    const { stack, template } = build('prod', { flowLogsDestinationBucketArn: ARCHIVE_ARN });

    it('creates one flow log for the VPC covering all traffic', () => {
      template.resourceCountIs('AWS::EC2::FlowLog', 1);
      template.hasResourceProperties('AWS::EC2::FlowLog', {
        ResourceType: 'VPC',
        ResourceId: { Ref: Match.stringLikeRegexp('^Vpc') },
        TrafficType: 'ALL',
        LogDestinationType: 's3',
        LogDestination: destination('central-log-archive'),
        MaxAggregationInterval: 600,
      });
    });

    it('records the default fields first and then the extra fields, including reject-reason', () => {
      const [flowLog] = Object.values(template.findResources('AWS::EC2::FlowLog')) as any[];
      const format: string = flowLog.Properties.LogFormat;
      expect(format).toBe(FLOW_LOG_FIELDS.map(f => `\${${f}}`).join(' '));
      expect(format.startsWith('${version} ${account-id} ${interface-id}')).toBe(true);
      expect(format).toContain('${reject-reason}');
      expect(format).toContain('${pkt-srcaddr}');
    });

    it('does not warn', () => {
      Annotations.fromStack(stack).hasNoWarning('*', Match.stringLikeRegexp('No VPC flow log destination is set'));
    });

    it('creates no log group and no delivery role', () => {
      template.resourceCountIs('AWS::Logs::LogGroup', 0);
      const flowLog = Object.values(template.findResources('AWS::EC2::FlowLog'))[0] as any;
      expect(flowLog.Properties.DeliverLogsPermissionArn).toBeUndefined();
    });

    it('does not add a stack output or export for the flow log', () => {
      const outputs = Object.keys(template.toJSON().Outputs ?? {});
      expect(outputs.filter(name => /flow/i.test(name))).toEqual([]);
    });
  });

  describe('options', () => {
    it('accepts a key prefix on the bucket ARN', () => {
      const { template } = build('prod', { flowLogsDestinationBucketArn: `${ARCHIVE_ARN}/vpc-flow-logs/prod` });
      template.hasResourceProperties('AWS::EC2::FlowLog', { LogDestination: destination('central-log-archive/vpc-flow-logs/prod') });
    });

    it('accepts 60 seconds, including as a command line string', () => {
      const { template } = build('prod', { flowLogsDestinationBucketArn: ARCHIVE_ARN, flowLogsMaxAggregationInterval: '60' });
      template.hasResourceProperties('AWS::EC2::FlowLog', { MaxAggregationInterval: 60 });
    });

    it('takes the destination from the environment block in cdk.json', () => {
      const { template } = build('prod', undefined, config => {
        config.vpcFlowLogs = { destinationBucketArn: ARCHIVE_ARN, maxAggregationInterval: 600 };
      });
      template.resourceCountIs('AWS::EC2::FlowLog', 1);
    });

    it('works in dev-test when a destination is given', () => {
      const { template } = build('dev-test', { flowLogsDestinationBucketArn: ARCHIVE_ARN });
      template.resourceCountIs('AWS::EC2::FlowLog', 1);
    });
  });

  describe('validation', () => {
    it.each([
      'central-log-archive',
      'arn:aws:s3:::',
      'arn:aws:iam::123456789012:role/x',
      'arn:aws:s3:::Bad_Bucket',
    ])('rejects destination %s', (value) => {
      expect(() => build('prod', { flowLogsDestinationBucketArn: value })).toThrow(/not an S3 bucket ARN/);
    });

    it.each(['30', '0', 'abc'])('rejects aggregation interval %s', (value) => {
      expect(() => build('prod', { flowLogsDestinationBucketArn: ARCHIVE_ARN, flowLogsMaxAggregationInterval: value }))
        .toThrow(/maxAggregationInterval must be 60 or 600/);
    });
  });

  describe('existing resources', () => {
    it('leaves the exported values and the VPC unchanged', () => {
      const without = build('prod').template.toJSON();
      const withLogs = build('prod', { flowLogsDestinationBucketArn: ARCHIVE_ARN }).template.toJSON();
      expect(withLogs.Outputs).toEqual(without.Outputs);
      const added = Object.keys(withLogs.Resources).filter(id => !(id in without.Resources));
      expect(added).toHaveLength(1);
      expect(withLogs.Resources[added[0]].Type).toBe('AWS::EC2::FlowLog');
      Object.keys(without.Resources).forEach(id => {
        expect(withLogs.Resources[id]).toEqual(without.Resources[id]);
      });
    });
  });
});

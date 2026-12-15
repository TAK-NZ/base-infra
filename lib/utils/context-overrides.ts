/**
 * Simplified context override utilities
 * Handles command-line context overrides with minimal complexity
 */

import * as cdk from 'aws-cdk-lib';
import { ContextEnvironmentConfig, VpcFlowLogsConfig } from '../stack-config';

/**
 * Applies context overrides to environment configuration
 * 
 * @param app - CDK App instance to read context from
 * @param baseConfig - Base environment configuration from cdk.json
 * @returns Configuration with applied overrides
 */
export function applyContextOverrides(
  app: cdk.App, 
  baseConfig: ContextEnvironmentConfig
): ContextEnvironmentConfig {
  // Top-level overrides
  const topLevelOverrides = {
    r53ZoneName: app.node.tryGetContext('r53ZoneName'),
    vpcCidr: app.node.tryGetContext('vpcCidr'),
    stackName: app.node.tryGetContext('stackName'),
  };

  return {
    ...baseConfig,
    ...Object.fromEntries(Object.entries(topLevelOverrides).filter(([_, v]) => v !== undefined)),
    networking: {
      ...baseConfig.networking,
      enableRedundantNatGateways: app.node.tryGetContext('enableRedundantNatGateways') ?? baseConfig.networking.enableRedundantNatGateways,
      createVpcEndpoints: app.node.tryGetContext('createVpcEndpoints') ?? baseConfig.networking.createVpcEndpoints,
      // CLI context values arrive as strings, so "false" must not be treated as truthy
      excludePublicSubnetsFromBpa: parseBooleanContext(app.node.tryGetContext('excludePublicSubnetsFromBpa')) ?? baseConfig.networking.excludePublicSubnetsFromBpa,
    },
    certificate: {
      ...baseConfig.certificate,
      transparencyLoggingEnabled: app.node.tryGetContext('transparencyLoggingEnabled') ?? baseConfig.certificate.transparencyLoggingEnabled,
    },
    general: {
      ...baseConfig.general,
      removalPolicy: app.node.tryGetContext('removalPolicy') || baseConfig.general.removalPolicy,
    },
    kms: {
      ...baseConfig.kms,
      enableKeyRotation: app.node.tryGetContext('enableKeyRotation') ?? baseConfig.kms.enableKeyRotation,
    },
    s3: {
      ...baseConfig.s3,
      enableVersioning: app.node.tryGetContext('enableVersioning') ?? baseConfig.s3.enableVersioning,
    },
    ecr: {
      ...baseConfig.ecr,
      imageRetentionCount: app.node.tryGetContext('imageRetentionCount') ?? baseConfig.ecr.imageRetentionCount,
      scanOnPush: app.node.tryGetContext('scanOnPush') ?? baseConfig.ecr.scanOnPush,
    },
    cloudTrail: {
      ...baseConfig.cloudTrail,
      // CLI context values arrive as strings, so "false" must not be treated as truthy
      enabled: parseBooleanContext(app.node.tryGetContext('createCloudTrail')) ?? baseConfig.cloudTrail.enabled,
    },
    vpcFlowLogs: applyFlowLogOverrides(app, baseConfig),
  };
}

function applyFlowLogOverrides(app: cdk.App, baseConfig: ContextEnvironmentConfig): VpcFlowLogsConfig | undefined {
  const destinationBucketArn = app.node.tryGetContext('flowLogsDestinationBucketArn') ?? baseConfig.vpcFlowLogs?.destinationBucketArn;
  const interval = app.node.tryGetContext('flowLogsMaxAggregationInterval') ?? baseConfig.vpcFlowLogs?.maxAggregationInterval;
  if (destinationBucketArn === undefined && interval === undefined) return undefined;
  const result: VpcFlowLogsConfig = {};
  // An empty string from the command line means "not set"
  if (destinationBucketArn !== undefined && String(destinationBucketArn).trim() !== '') {
    result.destinationBucketArn = String(destinationBucketArn).trim();
  }
  // CLI context values arrive as strings
  if (interval !== undefined) result.maxAggregationInterval = Number(interval);
  return result;
}
function parseBooleanContext(value: unknown): boolean | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'string') return value.trim().toLowerCase() !== 'false';
  return Boolean(value);
}

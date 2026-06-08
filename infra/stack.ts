import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import { Construct } from 'constructs';
import { Aspects } from 'aws-cdk-lib';
import { AwsSolutionsChecks, NagSuppressions } from 'cdk-nag';
import { resourceName } from './parameters.js';

export class ScheduledDenylistControlStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // cdk-nag AwsSolutionsChecks
    Aspects.of(this).add(new AwsSolutionsChecks({ verbose: true }));

    // Reference existing Secrets Manager secret
    const secretName = resourceName('secret', 'apikey');
    const secret = secretsmanager.Secret.fromSecretNameV2(
      this,
      'ApiKeySecret',
      secretName,
    );

    // CloudWatch Log Group
    const logGroupName = `/${resourceName('logs', 'scheduler')}`;
    const logGroup = new logs.LogGroup(this, 'SchedulerLogGroup', {
      logGroupName,
      retention: logs.RetentionDays.TWO_WEEKS,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // IAM Role for Lambda
    const lambdaRole = new iam.Role(this, 'LambdaRole', {
      roleName: resourceName('role', 'scheduler'),
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
    });

    // Grant CloudWatch Logs write permissions
    logGroup.grantWrite(lambdaRole);

    // Grant Secrets Manager read permission (least privilege)
    secret.grantRead(lambdaRole);

    // Lambda function
    const schedulerFunction = new nodejs.NodejsFunction(this, 'SchedulerFunction', {
      functionName: resourceName('lambda', 'scheduler'),
      runtime: lambda.Runtime.NODEJS_22_X,
      entry: 'src/handler.ts',
      handler: 'handler',
      memorySize: 128,
      timeout: cdk.Duration.seconds(60),
      role: lambdaRole,
      logGroup,
      environment: {
        SECRET_ID: secretName,
        NODE_OPTIONS: '--enable-source-maps',
      },
      bundling: {
        minify: true,
        sourceMap: true,
        target: 'node22',
        format: nodejs.OutputFormat.ESM,
        mainFields: ['module', 'main'],
        esbuildArgs: {
          '--conditions': 'module',
        },
      },
    });

    // EventBridge Rule (rate: 5 minutes)
    const rule = new events.Rule(this, 'SchedulerRule', {
      ruleName: resourceName('scheduler', 'denylist'),
      schedule: events.Schedule.rate(cdk.Duration.minutes(5)),
    });

    rule.addTarget(new targets.LambdaFunction(schedulerFunction));

    // cdk-nag suppressions for known acceptable findings
    NagSuppressions.addResourceSuppressions(
      lambdaRole,
      [
        {
          id: 'AwsSolutions-IAM4',
          reason: 'AWSLambdaBasicExecutionRole is acceptable for CloudWatch Logs access pattern. We use explicit log group grant instead.',
        },
        {
          id: 'AwsSolutions-IAM5',
          reason: 'Wildcard permission is required for CloudWatch Logs stream creation within the specific log group.',
        },
      ],
      true,
    );

    NagSuppressions.addResourceSuppressions(
      schedulerFunction,
      [
        {
          id: 'AwsSolutions-L1',
          reason: 'Node.js 22 is the latest supported runtime at time of implementation.',
        },
      ],
      true,
    );

    NagSuppressions.addStackSuppressions(this, [
      {
        id: 'AwsSolutions-IAM4',
        reason: 'Managed policies are acceptable for this single-purpose Lambda function.',
      },
    ]);
  }
}

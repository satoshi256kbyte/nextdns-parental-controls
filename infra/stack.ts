import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as scheduler from 'aws-cdk-lib/aws-scheduler';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import { Construct } from 'constructs';
import { Aspects } from 'aws-cdk-lib';
import { AwsSolutionsChecks, NagSuppressions } from 'cdk-nag';
import { resourceName } from './parameters.js';
import scheduleConfig from '../config/schedule-config.json';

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

    logGroup.grantWrite(lambdaRole);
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

    // IAM Role for EventBridge Scheduler
    const schedulerRole = new iam.Role(this, 'SchedulerRole', {
      roleName: resourceName('role', 'eventbridge'),
      assumedBy: new iam.ServicePrincipal('scheduler.amazonaws.com'),
    });

    schedulerFunction.grantInvoke(schedulerRole);

    // Create Scheduler for each time window (enable at startTime, disable at endTime)
    const windows = scheduleConfig.windows;
    windows.forEach((window, index) => {
      const [startHour, startMinute] = window.startTime.split(':');
      const [endHour, endMinute] = window.endTime.split(':');

      // Enable schedule (block ON at startTime)
      new scheduler.CfnSchedule(this, `EnableSchedule${index}`, {
        name: resourceName('scheduler', `enable-${index}`),
        scheduleExpression: `cron(${startMinute} ${startHour} * * ? *)`,
        scheduleExpressionTimezone: 'Asia/Tokyo',
        flexibleTimeWindow: { mode: 'OFF' },
        target: {
          arn: schedulerFunction.functionArn,
          roleArn: schedulerRole.roleArn,
          input: JSON.stringify({ action: 'enable' }),
        },
        state: 'ENABLED',
      });

      // Disable schedule (block OFF at endTime)
      new scheduler.CfnSchedule(this, `DisableSchedule${index}`, {
        name: resourceName('scheduler', `disable-${index}`),
        scheduleExpression: `cron(${endMinute} ${endHour} * * ? *)`,
        scheduleExpressionTimezone: 'Asia/Tokyo',
        flexibleTimeWindow: { mode: 'OFF' },
        target: {
          arn: schedulerFunction.functionArn,
          roleArn: schedulerRole.roleArn,
          input: JSON.stringify({ action: 'disable' }),
        },
        state: 'ENABLED',
      });
    });

    // cdk-nag suppressions
    NagSuppressions.addResourceSuppressions(
      lambdaRole,
      [
        {
          id: 'AwsSolutions-IAM4',
          reason: 'AWSLambdaBasicExecutionRole is acceptable for CloudWatch Logs access pattern.',
        },
        {
          id: 'AwsSolutions-IAM5',
          reason: 'Wildcard permission is required for CloudWatch Logs stream creation within the specific log group.',
        },
      ],
      true,
    );

    NagSuppressions.addResourceSuppressions(
      schedulerRole,
      [
        {
          id: 'AwsSolutions-IAM4',
          reason: 'Scheduler role only needs lambda:InvokeFunction on the specific function.',
        },
        {
          id: 'AwsSolutions-IAM5',
          reason: 'Wildcard on function qualifier is required by CDK grantInvoke for version/alias support.',
          appliesTo: [
            {
              regex: '/^Resource::.*:\\*$/g',
            },
          ],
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

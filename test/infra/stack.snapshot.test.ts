import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { describe, it, expect } from 'vitest';
import { ScheduledDenylistControlStack } from '../../infra/stack.js';

describe('CDK Stack Snapshot', () => {
  const app = new App();
  const stack = new ScheduledDenylistControlStack(app, 'TestStack');
  const template = Template.fromStack(stack);

  it('should match snapshot', () => {
    expect(template.toJSON()).toMatchSnapshot();
  });

  it('should have a Lambda function with Node.js 22 runtime', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      Runtime: 'nodejs22.x',
      MemorySize: 128,
      Timeout: 60,
    });
  });

  it('should have EventBridge Schedulers with cron expressions', () => {
    template.hasResourceProperties('AWS::Scheduler::Schedule', {
      ScheduleExpressionTimezone: 'Asia/Tokyo',
      FlexibleTimeWindow: { Mode: 'OFF' },
      State: 'ENABLED',
    });
  });

  it('should have a CloudWatch Log Group with 14-day retention', () => {
    template.hasResourceProperties('AWS::Logs::LogGroup', {
      RetentionInDays: 14,
    });
  });

  it('should have Lambda function with SECRET_ID environment variable', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      Environment: {
        Variables: {
          SECRET_ID: 'nextdns-pc-dev-secret-apikey',
        },
      },
    });
  });
});

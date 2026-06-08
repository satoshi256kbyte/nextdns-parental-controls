#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { ScheduledDenylistControlStack } from './stack.js';

const app = new cdk.App();

new ScheduledDenylistControlStack(app, 'ScheduledDenylistControlStack', {
  // env: { account: 'xxx', region: 'ap-northeast-1' },
});

import { Severity } from './severity.js';

class AlertingStrategy {
  constructor({ severity, channels, escalationMinutes }) {
    this.severity = severity;
    this.channels = channels;
    this.escalationMinutes = escalationMinutes;
  }

  classify(signal) {
    return {
      severity: signal.severity || this.severity,
      channels: this.channels,
      escalation_minutes: this.escalationMinutes,
      summary: `${signal.component_type} failure on ${signal.component_id}`
    };
  }
}

const strategies = {
  RDBMS: new AlertingStrategy({
    severity: Severity.P0,
    channels: ['pagerduty:database-oncall', 'slack:#sev0'],
    escalationMinutes: 5
  }),
  NOSQL: new AlertingStrategy({
    severity: Severity.P1,
    channels: ['pagerduty:storage-oncall', 'slack:#sev1'],
    escalationMinutes: 10
  }),
  CACHE: new AlertingStrategy({
    severity: Severity.P2,
    channels: ['slack:#cache-alerts'],
    escalationMinutes: 30
  }),
  QUEUE: new AlertingStrategy({
    severity: Severity.P1,
    channels: ['pagerduty:platform-oncall', 'slack:#queues'],
    escalationMinutes: 10
  }),
  MCP_HOST: new AlertingStrategy({
    severity: Severity.P1,
    channels: ['pagerduty:mcp-oncall', 'slack:#mcp-hosts'],
    escalationMinutes: 10
  }),
  API: new AlertingStrategy({
    severity: Severity.P2,
    channels: ['slack:#api-alerts'],
    escalationMinutes: 20
  }),
  DEFAULT: new AlertingStrategy({
    severity: Severity.P3,
    channels: ['slack:#ops-triage'],
    escalationMinutes: 60
  })
};

export function selectAlertingStrategy(componentType) {
  return strategies[componentType] || strategies.DEFAULT;
}

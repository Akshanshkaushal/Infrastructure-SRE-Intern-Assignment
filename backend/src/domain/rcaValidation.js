const requiredTextFields = ['category', 'fix_applied', 'prevention_steps'];

export function calculateMttrSeconds(startTime, endTime) {
  const start = new Date(startTime);
  const end = new Date(endTime);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new Error('start_time and end_time must be valid date-time values');
  }
  if (end < start) {
    throw new Error('end_time must be greater than or equal to start_time');
  }
  return Math.floor((end.getTime() - start.getTime()) / 1000);
}

export function validateRca(input = {}) {
  input = input || {};
  const errors = [];

  for (const field of requiredTextFields) {
    if (!input[field] || String(input[field]).trim().length < 3) {
      errors.push(`${field} is required`);
    }
  }

  if (!input.start_time) {
    errors.push('start_time is required');
  }
  if (!input.end_time) {
    errors.push('end_time is required');
  }

  let mttrSeconds = null;
  if (input.start_time && input.end_time) {
    try {
      mttrSeconds = calculateMttrSeconds(input.start_time, input.end_time);
    } catch (error) {
      errors.push(error.message);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    normalized: errors.length === 0 ? {
      start_time: new Date(input.start_time).toISOString(),
      end_time: new Date(input.end_time).toISOString(),
      category: String(input.category).trim(),
      fix_applied: String(input.fix_applied).trim(),
      prevention_steps: String(input.prevention_steps).trim(),
      submitted_by: input.submitted_by ? String(input.submitted_by).trim() : 'unknown',
      mttr_seconds: mttrSeconds
    } : null
  };
}

export function isRcaComplete(rca) {
  return validateRca(rca).valid;
}

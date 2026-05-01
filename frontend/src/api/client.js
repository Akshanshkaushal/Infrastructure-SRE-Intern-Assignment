const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    ...options
  });

  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch (error) {
    body = { error: text || response.statusText };
  }
  if (!response.ok) {
    const error = new Error(body?.error || `request failed with ${response.status}`);
    error.details = body?.details;
    error.status = response.status;
    throw error;
  }
  return body;
}

export const api = {
  listIncidents: () => request('/api/v1/incidents?status=ACTIVE&limit=100'),
  getIncident: (id) => request(`/api/v1/incidents/${id}`),
  submitRca: (id, payload) => request(`/api/v1/incidents/${id}/rca`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  }),
  transition: (id, status) => request(`/api/v1/incidents/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status, actor: 'ims-console' })
  }),
  health: () => request('/health')
};

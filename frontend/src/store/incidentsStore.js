import { create } from 'zustand';
import { api } from '../api/client.js';

export const useIncidentsStore = create((set, get) => ({
  incidents: [],
  selectedId: null,
  detail: null,
  loadingFeed: false,
  loadingDetail: false,
  savingRca: false,
  error: null,
  health: null,

  fetchHealth: async () => {
    try {
      const health = await api.health();
      set({ health });
    } catch (error) {
      set({ health: { status: 'degraded' } });
    }
  },

  fetchIncidents: async () => {
    set({ loadingFeed: true, error: null });
    try {
      const result = await api.listIncidents();
      const currentSelectedId = get().selectedId;
      const selectedStillActive = result.incidents.some((incident) => incident.id === currentSelectedId);
      const selectedId = selectedStillActive ? currentSelectedId : result.incidents[0]?.id || null;
      set({ incidents: result.incidents, selectedId, loadingFeed: false });
      if (selectedId) {
        await get().selectIncident(selectedId, { preserveSelection: true });
      } else {
        set({ detail: null });
      }
    } catch (error) {
      set({ error: error.message, loadingFeed: false });
    }
  },

  selectIncident: async (id) => {
    set({ selectedId: id, loadingDetail: true, error: null });
    try {
      const detail = await api.getIncident(id);
      set({ detail, loadingDetail: false });
    } catch (error) {
      set({ error: error.message, loadingDetail: false });
    }
  },

  submitRca: async (payload) => {
    const id = get().selectedId;
    if (!id) {
      return;
    }
    set({ savingRca: true, error: null });
    try {
      await api.submitRca(id, payload);
      const detail = await api.getIncident(id);
      set({ detail, savingRca: false });
    } catch (error) {
      set({ error: error.details?.join(', ') || error.message, savingRca: false });
      throw error;
    }
  },

  transition: async (status) => {
    const id = get().selectedId;
    if (!id) {
      return;
    }
    set({ error: null });
    try {
      await api.transition(id, status);
      await Promise.all([get().fetchIncidents(), get().selectIncident(id)]);
    } catch (error) {
      set({ error: error.details?.join(', ') || error.message });
    }
  }
}));

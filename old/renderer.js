import { PlayerCloud } from './PlayerCloud.js';
import { PlayerUI } from './PlayerUI.js';

const SUPABASE_URL = 'https://etllfcxshlkmjblavssu.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV0bGxmY3hzaGxrbWpibGF2c3N1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY4NDc3ODQsImV4cCI6MjA4MjQyMzc4NH0.12ULpJSy5vKkn78mlUJX4CXp72f9cVf2iQLhn_nsOQ4';
const DISPLAY_ID = '0000';

const ui = new PlayerUI();

const cloud = new PlayerCloud({
  supabaseUrl: SUPABASE_URL,
  supabaseKey: SUPABASE_ANON_KEY,
  displayId: DISPLAY_ID,
  onCommand: async (cmd) => {
    console.log('Comando ricevuto:', cmd);

    if (cmd.type === 'run') {
      ui.start();
    }

    if (cmd.type === 'stop') {
      ui.stop();
    }

    if (cmd.type === 'updatePlaylist') {
      const playlist = await cloud.loadPlaylist(cmd.payload.playlist_id);
      ui.setPlaylist(playlist);
    }
  }
});

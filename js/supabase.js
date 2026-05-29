const SUPABASE_URL = "https://zybovuznsxgpssmjliom.supabase.co";
const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inp5Ym92dXpuc3hncHNzbWpsaW9tIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk5NDQwNzQsImV4cCI6MjA5NTUyMDA3NH0.kfTzRMUqz2A5zGrx1F_K3IyVIBgGYx4ysQF5HHLiDzI";

function initSupabaseClient() {
  if (!window.supabase?.createClient) {
    console.error("Supabase CDN이 로드되지 않았습니다.");
    return null;
  }

  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  window.supabaseClient = client;
  window.db = client;
  return client;
}

const supabaseClient = initSupabaseClient();

function getRecordsClient() {
  return window.supabaseClient || window.db || null;
}

function createClientError() {
  return { message: "Supabase 연결이 준비되지 않았습니다." };
}

async function createRecord(payload) {
  const client = getRecordsClient();
  if (!client) return { data: null, error: createClientError() };

  const { data, error } = await client
    .from("records")
    .insert(payload)
    .select("id")
    .single();

  return { data, error };
}

async function readRecordById(recordId, userId) {
  const client = getRecordsClient();
  if (!client) return { data: null, error: createClientError() };

  let query = client.from("records").select("*").eq("id", recordId);
  if (userId) query = query.eq("user_id", userId);

  const { data, error } = await query.single();
  return { data, error };
}

async function readLatestRecordByUser(userId) {
  const client = getRecordsClient();
  if (!client) return { data: null, error: createClientError() };

  const { data, error } = await client
    .from("records")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .single();

  return { data, error };
}

async function updateRecordById(recordId, payload, userId) {
  const client = getRecordsClient();
  if (!client) return { data: null, error: createClientError() };

  let query = client.from("records").update(payload).eq("id", recordId);
  if (userId) query = query.eq("user_id", userId);

  const { data, error } = await query.select("id");
  return { data: data?.[0] ?? null, error };
}

async function deleteRecordById(recordId, userId) {
  const client = getRecordsClient();
  if (!client) return { data: null, error: createClientError() };

  let query = client.from("records").delete().eq("id", recordId);
  if (userId) query = query.eq("user_id", userId);

  const { data, error } = await query.select("id");
  return { data: data?.[0] ?? null, error };
}

async function deleteAllRecordsByUser(userId) {
  const client = getRecordsClient();
  if (!client) return { data: null, error: createClientError() };

  if (!userId) return { data: null, error: { message: "User ID가 필요합니다." } };

  const { data, error } = await client
    .from("records")
    .delete()
    .eq("user_id", userId)
    .select("id");

  return { data, error };
}

window.recordsApi = {
  createRecord,
  readRecordById,
  readLatestRecordByUser,
  updateRecordById,
  deleteRecordById,
  deleteAllRecordsByUser,
};

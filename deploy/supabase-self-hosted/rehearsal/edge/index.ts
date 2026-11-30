Deno.serve(async (request) => {
  if (request.method !== 'GET') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 })
  }

  const authorization = request.headers.get('authorization')
  if (!authorization) {
    return Response.json({ error: 'Missing bearer token' }, { status: 401 })
  }

  // Use the caller's token so PostgREST applies its grants and RLS policies.
  const url = new URL('/rest/v1/qc_rehearsal_probe?select=value', Deno.env.get('SUPABASE_URL'))
  const data = await fetch(url, {
    headers: {
      apikey: Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      authorization,
    },
  })
  return new Response(data.body, {
    status: data.status,
    headers: { 'Content-Type': 'application/json' },
  })
})

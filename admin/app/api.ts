const URL = process.env.NEXT_PUBLIC_API || 'http://localhost:4000';
export async function post(path: string, body: object, headers: Record<string, string>) {
  const r = await fetch(URL + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) throw new Error(data.message);
  return data;
}

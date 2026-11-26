export type Market = {
  address: string; question: string; category: string; marketTier: string; status: string;
  odds: { yes: number; no: number }; closesAt: string; evidenceCutoffAt: string;
  pots: { judgement: string; settlement: string }; resolutionCriteria: string; delphiUrl: string;
};

export async function fetchMarkets(): Promise<Market[]> {
  const res = await fetch('https://competition.delphi.fyi/markets.json');
  if (!res.ok) throw new Error(`markets.json ${res.status}`);
  const list = (await res.json()) as Market[];
  const now = Date.now();
  return list.filter(m => m.status === 'open' && Date.parse(m.evidenceCutoffAt) > now);
}
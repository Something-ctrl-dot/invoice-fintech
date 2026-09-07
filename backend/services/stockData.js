const TICKER_MAP = {
  'Bharat Petroleum': 'BPCL.NS',
  'Reliance Industries': 'RELIANCE.NS',
  'Tata Motors': 'TATAMOTORS.NS',
  'Infosys': 'INFY.NS',
};

async function fetchAlphaVantage(ticker, apiKey) {
  console.log('>>> API Key present?', !!apiKey, 'Key length:', apiKey?.length);
  console.log('>>> Fetching ticker:', ticker);

  if (!apiKey) {
      console.log('>>> ERROR: No API key provided');
      return null;
  }

  try {
      const url = `https://www.alphavantage.co/query?function=OVERVIEW&symbol=${ticker}&apikey=${apiKey}`;
      console.log('>>> URL:', url);

      const res = await fetch(url);
      const data = await res.json();

      console.log('>>> RAW RESPONSE KEYS:', Object.keys(data));
      console.log('>>> RAW RESPONSE:', JSON.stringify(data).slice(0, 800));

      if (data.Note) {
          console.log('>>> RATE LIMITED:', data.Note);
          return null;
      }
      if (data.Information) {
          console.log('>>> INFO MESSAGE:', data.Information);
          return null;
      }
      if (!data.Symbol) {
          console.log('>>> No Symbol in response. Full response:', JSON.stringify(data));
          return null;
      }

      return {
          market_cap_cr: data.MarketCapitalization 
              ? (parseInt(data.MarketCapitalization) / 10000000).toFixed(2) 
              : null,
          pe_ratio: data.PERatio || null,
          revenue_cr: data.RevenueTTM 
              ? (parseInt(data.RevenueTTM) / 10000000).toFixed(2) 
              : null,
          profit_margin_pct: data.OperatingMarginTTM 
              ? parseFloat(data.OperatingMarginTTM).toFixed(2) 
              : null,
          debt_equity_ratio: data.DebtToEquityRatio || null,
          current_ratio: data.CurrentRatio || null,
          roe_pct: data.ReturnOnEquityTTM 
              ? parseFloat(data.ReturnOnEquityTTM).toFixed(2) 
              : null,
          source: 'alphavantage-live'
      };
  } catch (e) {
      console.log('>>> FETCH ERROR:', e.message);
      return null;
  }
}

async function getLiveFinancials(buyerName, apiKey) {
  const ticker = TICKER_MAP[buyerName];
  console.log('>>> Looking up ticker for:', buyerName, '->', ticker);
  if (!ticker || !apiKey) {
      console.log('>>> Missing ticker or apiKey');
      return null;
  }
  return await fetchAlphaVantage(ticker, apiKey);
}

module.exports = { getLiveFinancials };
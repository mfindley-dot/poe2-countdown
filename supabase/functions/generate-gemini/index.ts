import { serve } from "https://deno.land/std@0.168.0/http/server.ts"

// 1. Maintain bulletproof CORS clearance headers for GitHub Pages
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  // 2. Resolve browser preflight options handshake immediately
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: corsHeaders })
  }

  try {
    // 3. Extract the encrypted key from your secure vault storage
    const geminiKey = Deno.env.get("GEMINI_API_KEY");
    if (!geminiKey) {
      return new Response(
        JSON.stringify({ error: "Missing GEMINI_API_KEY in Supabase Vault." }), 
        { status: 500, headers: corsHeaders }
      );
    }

    const { prompt } = await req.json();

    // 4. Stable REST endpoint for Nano Banana 2 utilizing standard content loops
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent?key=${geminiKey}`;
    
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }]
      })
    });

    const data = await response.json();

    // 5. If Google throws an API internal block, expose the exact text message clearly
    if (!response.ok || data.error) {
      const errMsg = data.error?.message || "Unknown Google API routing mismatch";
      return new Response(
        JSON.stringify({ error: `Gemini API returned error: ${errMsg}` }), 
        { status: response.status || 400, headers: corsHeaders }
      );
    }
    
    // 6. Return the clean native inline image parts directly to room.html
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (error) {
    return new Response(
      JSON.stringify({ error: error.message }), 
      { status: 500, headers: corsHeaders }
    );
  }
})

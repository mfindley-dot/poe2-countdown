import { serve } from "https://deno.land/std@0.168.0/http/server.ts"

// 1. Maintain bulletproof CORS clearance headers for standalone and extension clients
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
    // 3. Extract the active key from cloud layer vault
    const geminiKey = Deno.env.get("GEMINI_API_KEY");
    if (!geminiKey) {
      return new Response(
        JSON.stringify({ error: "Missing GEMINI_API_KEY in Supabase Vault." }), 
        { status: 500, headers: corsHeaders }
      );
    }

    const body = await req.json();
    let contents = body.contents;
    const prompt = body.prompt;
    const systemInstruction = body.systemInstruction;
    const generationConfig = body.generationConfig;
    const ALLOWED_MODELS = new Set([
      "gemini-3.5-flash-lite",
      "gemini-3.5-flash",
      "gemini-3.8-flash",
      "gemini-2.5-flash"
    ]);
    const requestedModel = typeof body.model === "string" ? body.model.trim() : "";
    const model = ALLOWED_MODELS.has(requestedModel) ? requestedModel : "gemini-3.5-flash-lite";

    // 4. Construct content payload if client sent raw prompt string
    if (!contents) {
      if (prompt) {
        contents = [{ role: "user", parts: [{ text: prompt }] }];
      } else {
        return new Response(
          JSON.stringify({ error: "Either 'prompt' or 'contents' must be provided." }), 
          { status: 400, headers: corsHeaders }
        );
      }
    }

    // 5. Stable REST endpoint targeting current Gemini Flash Lite model
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`;
    
    const requestBody: any = {
      contents: contents
    };
    
    if (systemInstruction) {
      requestBody.systemInstruction = typeof systemInstruction === "string"
        ? { parts: [{ text: systemInstruction }] }
        : systemInstruction;
    }
    
    if (generationConfig) {
      requestBody.generationConfig = generationConfig;
    }

    console.log(`[appraise-item] Proxying request to Gemini API (${model})...`);
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody)
    });

    const data = await response.json();

    // 6. Return exact error message clearly if Google fails
    if (!response.ok || data.error) {
      const errMsg = data.error?.message || "Unknown Google API routing mismatch";
      console.error(`[appraise-item] Google API returned error:`, errMsg);
      return new Response(
        JSON.stringify({ error: `Gemini API returned error: ${errMsg}` }), 
        { status: response.status || 400, headers: corsHeaders }
      );
    }
    
    console.log(`[appraise-item] Successfully received response from Gemini API.`);
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error(`[appraise-item] Critical edge function catch:`, error.message);
    return new Response(
      JSON.stringify({ error: error.message }), 
      { status: 500, headers: corsHeaders }
    );
  }
})

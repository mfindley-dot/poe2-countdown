import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { encode } from "https://deno.land/std@0.168.0/encoding/base64.ts"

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

    const body = await req.json();
    let contents = body.contents;
    const prompt = body.prompt;
    const imageUrls = body.imageUrls || [];
    const systemInstruction = body.systemInstruction;
    const generationConfig = body.generationConfig;
    const ALLOWED_MODELS = new Set([
      "gemini-3.5-flash-lite",
      "gemini-3.5-flash",
      "gemini-3.8-flash",
      "gemini-3.1-flash-image",
      "gemini-3-pro-image",
      "lyria-3-pro-preview",
      "lyria-3-clip-preview"
    ]);
    const requestedModel = typeof body.model === "string" ? body.model.trim() : "";
    const model = ALLOWED_MODELS.has(requestedModel) ? requestedModel : "gemini-3.1-flash-image";

    const ALLOWED_IMAGE_HOSTS = new Set([
      "poe2db.tw",
      "cdn.poe2db.tw",
      "web.poecdn.com",
      "qqljadcpxsubawmzkecl.supabase.co"
    ]);
    function isAllowedImageUrl(rawUrl: unknown): rawUrl is string {
      if (typeof rawUrl !== "string") return false;
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== "https:") return false;
        const host = parsed.hostname.toLowerCase();
        return ALLOWED_IMAGE_HOSTS.has(host) || host.endsWith(".poecdn.com") || host.endsWith(".poe2db.tw");
      } catch {
        return false;
      }
    }

    // 4. If contents is not provided, fall back to constructing it from prompt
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

    // 5. Fetch and encode allowlisted image URLs (SSRF-guarded), then inject them as inlineData parts
    if (Array.isArray(imageUrls) && imageUrls.length > 0) {
      const fetchedParts: any[] = [];
      for (const url of imageUrls.slice(0, 12)) {
        if (!isAllowedImageUrl(url)) {
          console.warn(`[generate-gemini] Blocked non-allowlisted imageUrl: ${String(url)}`);
          continue;
        }
        try {
          console.log(`[generate-gemini] Fetching item graphic for Gemini context: ${url}`);
          const imgRes = await fetch(url);
          if (imgRes.ok) {
            const arrayBuffer = await imgRes.arrayBuffer();
            const base64 = encode(new Uint8Array(arrayBuffer));
            let mimeType = imgRes.headers.get("content-type") || "image/png";
            if (!mimeType.startsWith("image/")) {
              mimeType = "image/png";
            }
            fetchedParts.push({
              inlineData: {
                mimeType: mimeType,
                data: base64
              }
            });
            console.log(`[generate-gemini] Successfully fetched and encoded: ${url} (${mimeType})`);
          } else {
            console.warn(`[generate-gemini] Failed to fetch image: ${url}, status: ${imgRes.status}`);
          }
        } catch (err) {
          console.error(`[generate-gemini] Error fetching image ${url}:`, err);
        }
      }

      // Prepend fetched images to the first user content block's parts
      if (fetchedParts.length > 0) {
        const userContent = contents.find((c: any) => c.role === "user") || contents[0];
        if (userContent) {
          if (!userContent.parts) userContent.parts = [];
          userContent.parts = [...fetchedParts, ...userContent.parts];
        }
      }
    }

    // 6. Stable REST endpoint targeting the requested model dynamically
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

    const response = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody)
    });

    const data = await response.json();

    // 7. If Google throws an API internal block, expose the exact text message clearly
    if (!response.ok || data.error) {
      const errMsg = data.error?.message || "Unknown Google API routing mismatch";
      return new Response(
        JSON.stringify({ error: `Gemini API returned error: ${errMsg}` }), 
        { status: response.status || 400, headers: corsHeaders }
      );
    }
    
    // 8. Return the clean native inline image parts directly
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

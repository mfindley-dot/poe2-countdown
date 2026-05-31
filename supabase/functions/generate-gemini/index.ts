import { serve } from "https://deno.land/std@0.168.0/http/server.ts"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS, PUT, DELETE',
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: corsHeaders })
  }

  try {
    const { prompt, systemInstruction, generationConfig, model, contents } = await req.json()

    // 1. Read the secure environment variable
    const apiKey = Deno.env.get('GEMINI_API_KEY')
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: 'GEMINI_API_KEY environment variable is not configured' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 2. Determine target model and construct request body
    const activeModel = model || 'gemini-2.5-flash'
    const isImagen = activeModel.startsWith('imagen-')
    const method = isImagen ? 'generateImages' : 'generateContent'
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${activeModel}:${method}?key=${apiKey}`
    
    let requestBody: any = {}
    if (isImagen) {
      // Extract prompt text
      let promptText = prompt
      if (!promptText && contents && Array.isArray(contents)) {
        promptText = contents[0]?.parts?.[0]?.text
      }
      requestBody = {
        prompt: promptText || "A character portrait",
        numberOfImages: generationConfig?.numberOfImages || 1,
        aspectRatio: generationConfig?.aspectRatio || "3:4",
        outputMimeType: generationConfig?.outputMimeType || "image/jpeg"
      }
    } else {
      if (contents) {
        requestBody.contents = contents
      } else {
        requestBody.contents = [{ parts: [{ text: prompt }] }]
      }

      if (systemInstruction) {
        requestBody.systemInstruction = { parts: [{ text: systemInstruction }] }
      }

      if (generationConfig) {
        requestBody.generationConfig = generationConfig
      }
    }

    // 3. Call Google's Gemini API
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
    })

    if (!response.ok) {
      const errText = await response.text()
      return new Response(
        JSON.stringify({ error: `Gemini API returned error: ${errText}` }),
        { status: response.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const data = await response.json()
    return new Response(
      JSON.stringify(data),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})

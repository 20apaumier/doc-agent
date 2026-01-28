"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.callOpenAi = callOpenAi;
async function callOpenAi(request) {
    const body = {
        model: request.model,
        temperature: request.temperature,
        messages: [
            { role: "system", content: "You are a technical documentation assistant. Output strict JSON only." },
            { role: "user", content: request.prompt },
        ],
    };
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${request.apiKey}`,
        },
        body: JSON.stringify(body),
    });
    if (!response.ok) {
        const text = await response.text();
        throw new Error(`OpenAI request failed: ${response.status} ${text}`);
    }
    const json = await response.json();
    const content = json.choices?.[0]?.message?.content;
    if (!content) {
        throw new Error("OpenAI response missing content");
    }
    try {
        return JSON.parse(content);
    }
    catch (error) {
        throw new Error("Failed to parse OpenAI JSON response");
    }
}

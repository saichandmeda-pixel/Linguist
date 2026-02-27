import { GoogleGenAI, Type } from "@google/genai";
import { Subtitle, Language } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export async function generateSubtitles(
  videoBase64: string,
  mimeType: string,
  targetLanguage: Language
): Promise<Subtitle[]> {
  const model = "gemini-3-flash-preview";
  
  const prompt = `
    Analyze this video (which is in Hindi or English). 
    1. Transcribe the audio exactly in its original language.
    2. Translate the transcription into ${targetLanguage}.
    3. Provide the ${targetLanguage} translation as subtitles with precise start and end timestamps in seconds.
    4. Return ONLY a JSON array of subtitle objects.
  `;

  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        parts: [
          {
            inlineData: {
              data: videoBase64,
              mimeType: mimeType,
            },
          },
          { text: prompt },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            start: { type: Type.NUMBER, description: "Start time in seconds" },
            end: { type: Type.NUMBER, description: "End time in seconds" },
            text: { type: Type.STRING, description: "Subtitle text in " + targetLanguage },
          },
          required: ["start", "end", "text"],
        },
      },
    },
  });

  const rawJson = response.text;
  if (!rawJson) throw new Error("No response from Gemini");

  const parsed = JSON.parse(rawJson);
  return parsed.map((s: any, index: number) => ({
    ...s,
    id: `sub-${index}-${Date.now()}`,
  }));
}

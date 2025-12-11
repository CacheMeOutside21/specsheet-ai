import { supabaseServer } from '@/lib/supabaseServer';
import { NextRequest, NextResponse } from 'next/server';
import {
  TextractClient,
  DetectDocumentTextCommand,
} from '@aws-sdk/client-textract';
import OpenAI from 'openai';

export const runtime = 'nodejs';

const textractClient = new TextractClient({
  region: process.env.AWS_REGION,
});

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file');
    const userId = formData.get('userId') as string | null;

    if (!userId) {
    return NextResponse.json(
        { error: 'Missing user ID. Please log in again.' },
        { status: 401 },
    );
    }


    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: 'No file uploaded' },
        { status: 400 },
      );
    }

    // 🔒 SIMPLE DAILY USAGE LIMIT
    const MAX_DAILY_USES = 10;

    const since = new Date();
    since.setHours(since.getHours() - 24);

    const { count, error: usageError } = await supabaseServer
    .from('usage_events')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', since.toISOString());

    if (usageError) {
    console.error('Error checking usage:', usageError);
    } else if ((count ?? 0) >= MAX_DAILY_USES) {
    return NextResponse.json(
        {
        error:
            'You have reached your daily limit of free runs. Please try again tomorrow.',
        },
        { status: 429 },
    );
    }


    const fileName = file.name || 'uploaded-file';

    // Convert upload to bytes
    const arrayBuffer = await file.arrayBuffer();
    const bytes = Buffer.from(arrayBuffer);

    // Ask Textract to detect text (works for many PDFs + images)
    const textractResponse = await textractClient.send(
      new DetectDocumentTextCommand({
        Document: { Bytes: bytes },
      }),
    );

    const lines =
      textractResponse.Blocks?.filter(
        (b) => b.BlockType === 'LINE' && b.Text,
      ).map((b) => b.Text) ?? [];

    const fullText = lines.join('\n');

    if (!fullText || fullText.trim().length === 0) {
      return NextResponse.json(
        {
          error:
            'No text could be extracted from this document. It may be empty, purely graphical, or in an unsupported format.',
        },
        { status: 400 },
      );
    }

    const systemPrompt = `
You are an assistant that extracts structured specifications for used industrial equipment
from raw manual or datasheet text and writes a sales listing.

Return ONLY valid JSON with this shape:

{
  "specs": {
    "manufacturer": string | null,
    "model": string | null,
    "year": string | null,
    "category": string | null,
    "power_supply": string | null,
    "dimensions": string | null,
    "weight": string | null,
    "capacity": string | null,
    "included_accessories": string | null,
    "condition_notes": string | null,
    "other_key_specs": string | null
  },
  "listingDescription": string
}

If a field is unknown, set it to null or an empty string. Do NOT include any extra keys.
    `.trim();

    const userPrompt = `
Here is text from an equipment manual or datasheet (for example, a motor, generator, CNC machine,
forklift, compressor, or an IC / module used in industrial contexts).

1. Extract the most relevant specifications for selling the item on an equipment marketplace.
2. Fill the "specs" object.
3. Write a concise, compelling listingDescription suitable for a marketplace listing.

TEXT:
"""${fullText.slice(0, 12000)}"""
    `.trim();

    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.2,
    });

    const raw = completion.choices[0]?.message?.content || '{}';
    let parsed: any;

    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = {
        specs: {
          manufacturer: null,
          model: null,
          year: null,
          category: null,
          power_supply: null,
          dimensions: null,
          weight: null,
          capacity: null,
          included_accessories: null,
          condition_notes: null,
          other_key_specs: null,
        },
        listingDescription:
          'AI was unable to parse a detailed listing from this document.',
      };
    }

    const specs = {
      ...parsed.specs,
      sourceFileName: fileName,
      rawExtractedTextSample: fullText.slice(0, 2000),
    };

    const listingDescription =
      parsed.listingDescription ||
      'AI did not return a listing description.';

      // Log usage event (best-effort; don't block user if it fails)
    const { error: insertError } = await supabaseServer
    .from('usage_events')
    .insert({ user_id: userId });

    if (insertError) {
    console.error('Error inserting usage event:', insertError);
    }


    return NextResponse.json({ specs, listingDescription }, { status: 200 });
  } catch (err: any) {
  console.error('Error in /api/process:', err);

  const message = err.message ?? String(err);

  // Special case: Textract "unsupported document format"
  if (message.includes('unsupported document format')) {
    return NextResponse.json(
      {
        error:
          'This PDF format is not supported yet. Try another file, or re-save it as a standard PDF or image.',
        details: message,
      },
      { status: 415 }, // unsupported media type
    );
  }

  return NextResponse.json(
    {
      error: 'Server error processing file',
      details: message,
    },
    { status: 500 },
  );
}
}
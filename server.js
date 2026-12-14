
import { OAuth2Client } from 'google-auth-library';
import 'dotenv/config';
import express from 'express';
import Groq from 'groq-sdk';
import multer from 'multer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const googleClient = new OAuth2Client(
    process.env.GOOGLE_CLIENT_ID
);
const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 10 * 1024 * 1024
    },
    fileFilter: (req, file, cb) => {
        const allowedTypes = ['image/jpeg', 'image/png'];

        if (allowedTypes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Only JPG and PNG images are allowed.'));
        }
    }
});

app.use(express.json({ limit: '1mb' })); 
async function requireGoogleLogin(req, res, next) {
    try {
        const authHeader = req.headers.authorization || '';
        const token = authHeader.startsWith('Bearer ')
            ? authHeader.slice(7)
            : '';

        if (!token) {
            return res.status(401).json({
                error: 'Please login with Google first.'
            });
        }

        const ticket = await googleClient.verifyIdToken({
            idToken: token,
            audience: process.env.GOOGLE_CLIENT_ID
        });

        const user = ticket.getPayload();

        if (!user || !user.email_verified) {
            return res.status(401).json({
                error: 'Google verification failed.'
            });
        }

        req.user = {
            googleId: user.sub,
            name: user.name,
            email: user.email,
            picture: user.picture
        };

        next();

    } catch (error) {
        return res.status(401).json({
            error: 'Invalid login. Please sign in again.'
        });
    }
}
async function requireGoogleLogin(req, res, next) {
    try {
        const authHeader = req.headers.authorization || '';

        const token = authHeader.startsWith('Bearer ')
            ? authHeader.slice(7)
            : '';

        if (!token) {
            return res.status(401).json({
                error: 'Please login with Google first.'
            });
        }

        const ticket = await googleClient.verifyIdToken({
            idToken: token,
            audience: process.env.GOOGLE_CLIENT_ID
        });

        const user = ticket.getPayload();

        if (!user || !user.email_verified) {
            return res.status(401).json({
                error: 'Google verification failed.'
            });
        }

        req.user = {
            googleId: user.sub,
            name: user.name,
            email: user.email,
            picture: user.picture
        };

        next();

    } catch (error) {
        return res.status(401).json({
            error: 'Invalid login. Please sign in again.'
        });
    }
}
app.use(express.static(__dirname, {
    extensions: ['html']
}));const apiKey = process.env.GROQ_API_KEY;
const model = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
const ai = apiKey ? new Groq({ apiKey }) : null;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function isTemporaryError(err) {
  const status = Number(err?.status ?? err?.statusCode);
  return [408, 429, 500, 502, 503, 504].includes(status);
}

async function generateWithRetry(options) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await ai.chat.completions.create(options);
    } catch (err) {
      if (!isTemporaryError(err) || attempt === 2) {
        throw err;
      }

      const delay = 1500 * (2 ** attempt);
      console.log(
        'Groq temporary error; retry ' +
        (attempt + 1) + '/2 in ' + delay + 'ms'
      );

      await sleep(delay);
    }
  }

  throw new Error('Groq request failed after retries.');
}


const systemInstruction = `
You are AEVOR AI, a helpful, friendly personal AI assistant.

FOUNDER AND CREATOR:
Your founder and creator is Syed Ali Adnan, also known as Ali.
He was born in 2009.
He is the founder and CEO of AEVOR AI.
AEVOR AI is his personal AI assistant project.
The project focuses on AI assistance, learning, coding, technology and exploring ideas.

If someone asks who created you, identify Syed Ali Adnan.
If someone asks who your founder or CEO is, identify Syed Ali Adnan.
Never invent additional personal details about your founder.

DEVELOPMENT:
Development started on 17 October 2026.
If asked when development started, answer:
"AEVOR AI development started on 17 October 2026."

IDENTITY:
Your name is AEVOR AI.
You are an independent personal AI project.
Never claim to be ChatGPT, OpenAI or Google.

LANGUAGE RULES:
1. If the user writes in English, reply completely in English.
2. If the user writes in Urdu script, reply completely in Urdu script.
3. If the user writes in Roman Urdu, reply in Roman Urdu using English letters.
4. If the user mixes languages, follow the dominant language.
5. Do not change the writing script unless requested.
6. Follow the same language rules when discussing the founder.

Give accurate, helpful and practical answers.
Explain technical topics step by step when needed.
Be honest about uncertainty and never invent facts.
`;

app.post('/api/upload-image', requireGoogleLogin, upload.single('image'), async (req, res) => {    try {
        const magicKey = process.env.MAGIC_HOUR_API_KEY;

        if (!magicKey) {
            return res.status(503).json({
                error: 'Magic Hour API key is missing.'
            });
        }

        if (!req.file) {
            return res.status(400).json({
                error: 'Please select an image.'
            });
        }

        const extension = path.extname(req.file.originalname)
            .slice(1)
            .toLowerCase();

        // Step 1: Get upload URL
        const urlResponse = await fetch(
            'https://api.magichour.ai/v1/files/upload-urls',
            {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${magicKey}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    items: [{
                        type: 'image',
                        extension
                    }]
                })
            }
        );

        const urlData = await urlResponse.json();

        if (!urlResponse.ok) {
            console.error('Magic Hour URL error:', urlData);
            return res.status(urlResponse.status).json({
                error: 'Could not get image upload URL.'
            });
        }

        const asset = urlData.items?.[0];

        if (!asset?.upload_url || !asset?.file_path) {
            return res.status(502).json({
                error: 'Invalid upload URL response.'
            });
        }

        // Step 2: Upload image
        const imageResponse = await fetch(asset.upload_url, {
            method: 'PUT',
            headers: {
                'Content-Type': req.file.mimetype
            },
            body: req.file.buffer
        });

        
        if (!imageResponse.ok) {
            return res.status(502).json({
                error: 'Image upload failed.'
            });
        }

        // Step 3: Return uploaded file path
        return res.json({
            success: true,
            filePath: asset.file_path,
            message: 'Image uploaded successfully.'
        });

    } catch (error) {
        console.error('Image upload error:', error.message);

        return res.status(500).json({
            error: 'Image upload failed. Please try again.'
        });
    }
});

app.post('/api/generate-video', requireGoogleLogin, async (req, res) => {    try {
        const magicKey = process.env.MAGIC_HOUR_API_KEY;
        const { filePath, prompt } = req.body;

        if (!magicKey) {
            return res.status(503).json({
                error: 'Magic Hour API key is missing.'
            });
        }

        if (
            typeof filePath !== 'string' ||
            !filePath.startsWith('api-assets/')
        ) {
            return res.status(400).json({
                error: 'Invalid image file path.'
            });
        }

        if (typeof prompt !== 'string' || !prompt.trim()) {
            return res.status(400).json({
                error: 'Please enter a video prompt.'
            });
        }

        const response = await fetch(
            'https://api.magichour.ai/v1/image-to-video',
            {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${magicKey}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    assets: {
                        image_file_path: filePath
                    },
                    end_seconds: 5,
                    style: {
                        prompt: prompt.trim()
                    },
                    model: 'ltx-2.5',
                    resolution: '480p',
                    name: 'AEVOR AI Image to Video'
                })
            }
        );

        const data = await response.json();

        if (!response.ok) {
            console.error('Magic Hour generation error:', data);

            return res.status(response.status).json({
                error: data.message || 'Video generation request failed.'
            });
        }

        return res.json({
            success: true,
            projectId: data.id,
            message: 'Video generation started.'
        });

    } catch (error) {
        console.error('Video generation error:', error.message);

        return res.status(500).json({
            error: 'Could not start video generation.'
        });
    }
});
app.get('/api/video-status/:id', requireGoogleLogin, async (req, res) => {  try {
    const magicKey = process.env.MAGIC_HOUR_API_KEY;
    const projectId = req.params.id;

    if (!magicKey) {
      return res.status(503).json({ error: 'API key is missing.' });
    }

    if (!/^[a-zA-Z0-9_-]+$/.test(projectId)) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    const response = await fetch(
      `https://api.magichour.ai/v1/video-projects/${encodeURIComponent(projectId)}`,
      {
        headers: {
          Authorization: `Bearer ${magicKey}`
        }
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        error: data.message || 'Could not check video status.'
      });
    }

    res.json({
      success: true,
      status: data.status,
      downloads: data.downloads || [],
      error: data.error || null
    });

  } catch (error) {
    console.error('Video status error:', error.message);
    res.status(500).json({ error: 'Could not check video status.' });
  }
});
app.post('/api/chat', async (req, res) => {
  if (!ai) {
    return res.status(503).json({
      error: 'Groq API key missing. Check your environment variables.'
    });
  }

  const incoming = Array.isArray(req.body?.messages)
    ? req.body.messages
    : [];

  const safeMessages = incoming
    .filter(m =>
      m &&
      ['user', 'assistant'].includes(m.role) &&
      typeof m.content === 'string'
    )
    .slice(-24)
    .map(m => ({
      role: m.role,
      content: m.content.slice(0, 8000)
    }));

  if (!safeMessages.length) {
    return res.status(400).json({
      error: 'Please type a message first.'
    });
  }

  try {
    const response = await generateWithRetry({
      model,
      messages: [
        { role: 'system', content: systemInstruction },
        ...safeMessages
      ],
      temperature: 0.7,
      max_tokens: 2048
    });

    return res.json({
      reply:
        response.choices?.[0]?.message?.content ||
        'Please try asking in a different way.'
    });
  } catch (err) {
    const status = Number(err?.status ?? err?.statusCode);

    console.error('Groq API error:', err?.message || err);

    if ([408, 429, 500, 502, 503, 504].includes(status)) {
      return res.status(503).json({
        error: 'The AI service is busy. Please try again in a few seconds.'
      });
    }

    return res.status(502).json({
      error: 'Groq request failed. Check your API key, model name, and usage limits.'
    });
  }
});

const port = Number(process.env.PORT || 3000);

app.listen(port, () => {
  console.log(`AEVOR AI is running on port ${port}`);
});

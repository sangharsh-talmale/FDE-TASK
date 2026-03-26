require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const graphService = require('./services/graphService');
const llmService = require('./services/llmService');

const app = express();
app.use(cors());
app.use(express.json());

// Serve static files from the React frontend build
app.use(express.static(path.join(__dirname, '../../frontend/dist')));

let cache = null;

app.get('/api/graph', async (req, res) => {
  if (!cache) cache = await graphService.build();
  res.json(cache);
});

// Example LLM endpoint
app.post('/api/chat', async (req, res) => {
  const { prompt } = req.body;

  if (!prompt || typeof prompt !== 'string') {
    return res.status(400).json({ error: "A valid prompt string is required." });
  }

  try {
    if (!cache) cache = await graphService.build();
    const response = await llmService.queryGraph(prompt, cache);
    res.json({ message: response });
  } catch (error) {
    console.error("LLM Error Detail:", error.message || error);
    console.warn("Executing local fallback query due to LLM failure.");
    if (!cache) cache = await graphService.build();
    const fallbackResponse = graphService.traceLifecycle(prompt);
    res.json({ message: fallbackResponse, isFallback: true });
  }
});

// The "catchall" handler: for any request that doesn't
// match one above, send back React's index.html file.
app.get(/^(?!\/api).*/, (req, res) => { // This regex matches everything EXCEPT paths starting with /api
  res.sendFile(path.join(__dirname, '../../frontend/dist/index.html'));
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));

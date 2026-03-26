const fs = require('fs');
const path = require('path');
const readline = require('readline');

async function readFolder(folderPath) {
  const absolutePath = path.resolve(folderPath);
  if (!fs.existsSync(absolutePath)) {
    console.warn(`[loadData] Directory not found: ${absolutePath}`);
    return [];
  }

  const files = fs.readdirSync(absolutePath).filter(f => f.endsWith('.jsonl'));
  if (files.length === 0) {
    console.warn(`[loadData] No .jsonl files found in: ${absolutePath}`);
  }
  
  let allData = [];

  for (const file of files) {
    const filePath = path.join(absolutePath, file);
    const fileStream = fs.createReadStream(filePath);
    const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

    for await (const line of rl) {
      if (line.trim()) {
        allData.push(JSON.parse(line));
      }
    }
  }
  return allData;
}

module.exports = { readFolder };

#!/usr/bin/env node
const fs = require('fs');
const axios = require('axios');
const { JSDOM } = require('jsdom');
const { Readability } = require('@mozilla/readability');
const TurndownService = require('turndown');

const args = process.argv.slice(2);
const help = args.includes('--help') || args.includes('-h');

if (help || args.length === 0) {
  console.log(`
claw-read - Turn URLs into Markdown

Usage:
  claw-read <url> [options]

Options:
  --selector, -s <sel>   CSS selector to extract (bypasses Readability)
  --json, -j             Output JSON with metadata
  --raw, -r              Output raw HTML instead of Markdown
  --help, -h             Show this help

Examples:
  claw-read https://example.com
  claw-read https://example.com/blog --json
  claw-read https://docs.xyz --selector "main.content"
`);
  process.exit(0);
}

const config = {
  url: args.find(a => a.startsWith('http')),
  selector: args.includes('--selector') ? args[args.indexOf('--selector') + 1] : (args.includes('-s') ? args[args.indexOf('-s') + 1] : null),
  json: args.includes('--json') || args.includes('-j'),
  raw: args.includes('--raw') || args.includes('-r')
};

if (!config.url) {
  console.error('Error: No URL provided.');
  process.exit(1);
}

async function run() {
  try {
    // 1. Fetch
    const response = await axios.get(config.url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
      },
      timeout: 10000
    });
    const html = response.data;

    // 2. Parse
    const doc = new JSDOM(html, { url: config.url });
    const document = doc.window.document;

    let contentHtml = '';
    let title = document.title;
    let byline = '';
    let length = 0;

    // 3. Extract
    if (config.selector) {
      const el = document.querySelector(config.selector);
      if (!el) {
        console.error(`Error: Selector "${config.selector}" not found.`);
        process.exit(1);
      }
      contentHtml = el.innerHTML;
      title = document.title; // Keep original title
    } else {
      const reader = new Readability(document);
      const article = reader.parse();
      if (!article) {
        console.error('Error: Could not extract content with Readability.');
        // Fallback to body?
        contentHtml = document.body.innerHTML;
      } else {
        contentHtml = article.content;
        title = article.title;
        byline = article.byline;
        length = article.length;
      }
    }

    // 4. Convert
    let output = '';
    if (config.raw) {
      output = contentHtml;
    } else {
      const turndownService = new TurndownService({
        headingStyle: 'atx',
        codeBlockStyle: 'fenced'
      });
      // Remove scripts and styles
      turndownService.remove(['script', 'style', 'iframe', 'noscript']);
      
      output = turndownService.turndown(contentHtml);
    }

    // 5. Output
    if (config.json) {
      console.log(JSON.stringify({
        title,
        byline,
        url: config.url,
        length,
        content: output
      }, null, 2));
    } else {
      console.log(`# ${title}\n`);
      if (byline) console.log(`*By ${byline}*\n`);
      console.log(`Source: ${config.url}\n`);
      console.log('---\n');
      console.log(output);
    }

  } catch (error) {
    console.error(`Error fetching URL: ${error.message}`);
    process.exit(1);
  }
}

run();

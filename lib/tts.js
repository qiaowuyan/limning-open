const { execSync } = require('child_process');
const path = require('path');
const fs   = require('fs');
const os   = require('os');

const VOICE    = 'zh-CN-XiaoxiaoNeural';
const EDGE_TTS = '/Users/penguin/miniconda3/bin/edge-tts';

function speak(text) {
  const out = path.join(os.tmpdir(), `lim_${Date.now()}.mp3`);
  // 末尾加停顿，防止 edge-tts 截断最后音节
  execSync(`"${EDGE_TTS}" --voice ${VOICE} --text ${JSON.stringify(text + '。')} --write-media "${out}"`, {
    timeout: 15000,
  });
  return out;
}

module.exports = { speak };

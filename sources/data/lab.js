// `line` and `emoji` feed scripts/saitec-cards.mjs.
const lab = (slug, title, url, emoji, line, color) => ({ title, url, emoji, line, color, slug, image: `${slug}.png`, imageMini: `${slug}-mini.png` })

export default [
    lab('github-run', 'GitHub Run', 'https://github.com/saitec/github-run', '🌱', 'One fix. One insight. Every day.', '#47c97a'),
    lab('reelfactory', 'ReelFactory', 'https://github.com/saitec/reelfactory', '🎞️', 'My content factory, out in the open.', '#ff5b2e'),
    lab('ai-car-perfume', 'AI Car Perfume', 'https://github.com/saitec/ai-car-perfume', '🚗', 'A model launches a car perfume company by itself.', '#9b6bff'),
    lab('ai-cloud-kitchen', 'AI Cloud Kitchen', 'https://github.com/saitec/ai-cloud-kitchen', '🍲', 'A model starts a cloud kitchen by itself.', '#ffb400'),
    lab('ai-browser-fork', 'AI Browser Fork', 'https://github.com/saitec/ai-browser-fork', '🌾', 'A model studies a new Chrome fork by itself.', '#5aa7ff'),
    lab('mac-vs-pc-remix', 'Mac vs PC Remix', 'https://github.com/saitec/mac-vs-pc-remix', '💻', 'The Mac and PC ads, remixed with AI video.', '#ff7ac3'),
    lab('generative-sound-sheets', 'Sound Sheets', 'https://github.com/saitec/generative-sound-sheets', '🔊', 'Sounds for future websites. All made in code.', '#ffd21f'),
    lab('apple-dna-design-study', 'Apple DNA Study', 'https://github.com/saitec/apple-dna-design-study', '🍎', 'Apple\'s interface habits, rebuilt for generative media.', '#ff5b2e'),
    lab('ai-lab-careers-page', 'AI Lab Careers', 'https://github.com/saitec/ai-lab-careers-page', '🚀', 'One painted day. Ten open roles.', '#2f7bff'),
    lab('research-studies', 'Research Studies', 'https://github.com/saitec/research-studies', '🧪', 'Voice research, a phone-OS site, video style kits.', '#47c97a'),
    lab('battle-cards', 'Battle Cards', 'https://battlecards.substack.com', '🃏', 'My Substack. One card for every idea.', '#9b6bff'),
    lab('skills', 'Skills.md', 'https://5aitec.com/skills', '🧠', 'What I know, written as skill files.', '#ffb400'),
    lab('foveated-encoder', 'Foveated VR', 'https://github.com/saitec/Foveated-Encoder-for-VR', '👁️', 'Sharp where you look. An early VR experiment.', '#5aa7ff'),
]

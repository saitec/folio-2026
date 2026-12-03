// Herdunherd's services. `cards` feed scripts/saitec-cards.mjs, which paints the What / How / Why images.
const project = (slug, data) => ({ ...data, slug, distinctions: [], images: [ `${slug}-1.png`, `${slug}-2.png`, `${slug}-3.png` ] })
const call = 'https://cal.com/5aitec/30min'

export default [
    project('identity', {
        title: 'Identity', titleSmall: [ 'Identity' ], url: call,
        attributes: { role: 'Service', at: [ 'From the', 'sketchbook' ] },
        color: '#ff5b4a', emoji: [ '✏️', '🎨', '🧢' ],
        cards: {
            what: 'Brands that look drawn by a person.',
            how: [ 'A long walk', 'A rough sketch', 'One brave mark' ],
            why: 'Templates make everyone look the same.'
        }
    }),
    project('campaigns', {
        title: 'Campaigns', titleSmall: [ 'Campaigns' ], url: call,
        attributes: { role: 'Service', at: [ 'From a', 'road trip' ] },
        color: '#ffc531', emoji: [ '🛣️', '📣', '🍔' ],
        cards: {
            what: 'Campaigns people retell at dinner.',
            how: [ 'Find the real problem', 'Go outside', 'Make it loud' ],
            why: 'The feed forgets. People remember.'
        }
    }),
    project('strategy', {
        title: 'Strategy', titleSmall: [ 'Strategy' ], url: call,
        attributes: { role: 'Service', at: [ 'From the', 'real problem' ] },
        color: '#5b8cff', emoji: [ '🧭', '🔦', '🗺️' ],
        cards: {
            what: 'We fix the thing, not the deck.',
            how: [ 'Listen', 'Find the problem', 'Say it in one line' ],
            why: 'A sharp line beats a thick deck.'
        }
    }),
    project('art-direction', {
        title: 'Art Direction', titleSmall: [ 'Art', 'Direction' ], url: call,
        attributes: { role: 'Service', at: [ 'From the', 'record store' ] },
        color: '#ff7ac3', emoji: [ '💿', '🖼️', '🎟️' ],
        cards: {
            what: 'Taste, borrowed from odd places.',
            how: [ 'Dig the crates', 'Steal like a fan', 'Make it yours' ],
            why: 'Everyone pulls the same refs. We don\'t.'
        }
    }),
    project('film', {
        title: 'Film & Motion', titleSmall: [ 'Film &', 'Motion' ], url: call,
        attributes: { role: 'Service', at: [ 'From the', '2am diner' ] },
        color: '#7fd1ff', emoji: [ '🎬', '🌙', '☕' ],
        cards: {
            what: 'Films made at odd hours.',
            how: [ 'Write it', 'Shoot it real', 'Cut it tight' ],
            why: 'Real footage still wins.'
        }
    }),
    project('experiments', {
        title: 'Experiments', titleSmall: [ 'Experi-', 'ments' ], url: call,
        attributes: { role: 'Service', at: [ 'From the', 'garage' ] },
        color: '#9b6bff', emoji: [ '🔧', '🧪', '💥' ],
        cards: {
            what: 'Happy accidents, kept on purpose.',
            how: [ 'Try weird', 'Break a rule', 'Ship the best one' ],
            why: 'The safe idea is already taken.'
        }
    }),
    project('herd-test', {
        title: 'The Herd Test', titleSmall: [ 'Herd', 'Test' ], url: call,
        attributes: { role: 'Free', at: [ 'For your', 'homepage' ] },
        color: '#47c97a', emoji: [ '🐑', '🪞', '🧹' ],
        cards: {
            what: 'Is your copy part of the herd?',
            how: [ 'Paste your line', 'Spot the cliches', 'Keep the real words' ],
            why: 'Sound like everyone, and nobody hears you.'
        }
    }),
]

// `cards` feed scripts/saitec-cards.mjs, which paints the What / How / Why images.
const project = (slug, data) => ({ ...data, slug, distinctions: [], images: [ `${slug}-1.png`, `${slug}-2.png`, `${slug}-3.png` ] })

export default [
    project('shopos', {
        title: 'ShopOS', titleSmall: [ 'ShopOS' ], url: 'https://shopos.ai',
        attributes: { role: [ 'Co-founder', '& CEO' ], at: [ 'Bangalore · Chennai', 'Dubai · US' ] },
        color: '#ff5b2e', emoji: [ '🏬', '🎨', '🤖' ],
        cards: {
            what: 'An AI roll-up for creative studios.',
            how: [ 'Feed', 'Sloosh', 'Deploy', 'Brand Memory' ],
            why: 'Pixels got cheap. Knowing which pixel is right did not.'
        }
    }),
    project('sloosh', {
        title: 'Sloosh', titleSmall: [ 'Sloosh' ], url: 'https://sloosh.ai',
        attributes: { role: 'Product', at: 'ShopOS' },
        color: '#ffd21f', emoji: [ '🐤', '🎬', '✨' ],
        cards: {
            what: 'A creative harness that creatives trust.',
            how: [ 'A process that works', 'becomes a space', 'you or your agent run it again' ],
            why: 'Brands are RLHF environments all by themselves.'
        }
    }),
    project('seeit', {
        title: 'SeeIt AI', titleSmall: [ 'SeeIt', 'AI' ], url: 'https://seeit.ai',
        attributes: { role: [ 'Open-source', 'contributor' ] },
        color: '#5aa7ff', emoji: [ '👓', '👁️', '🗣️' ],
        cards: {
            what: 'Any glasses. Any AI. An open lab for computers you wear.',
            how: [ 'Expert records once', 'AI writes the steps', 'Every worker sees them live' ],
            why: 'Assistants got smart. They are still blind.'
        }
    }),
    project('scapic', {
        title: 'Scapic', titleSmall: [ 'Scapic' ], url: 'https://5aitec.com',
        attributes: { role: [ 'Co-founder', '& CEO' ], with: [ 'Axilor · Speciale', 'Newfort Capital' ] },
        color: '#9b6bff', emoji: [ '🧊', '🖱️', '🔗' ],
        cards: {
            what: 'A no-code engine for AR and VR, built from India.',
            how: [ 'Drag, drop, publish', 'Get a link', 'AR or VR on any device' ],
            why: 'Flipkart acquired Scapic in November 2020.'
        }
    }),
    project('flipkart-camera', {
        title: 'Flipkart Camera', titleSmall: [ 'Flipkart', 'Camera' ], url: 'https://www.flipkart.com',
        attributes: { role: [ 'Head of', 'Product' ], at: 'Flipkart' },
        color: '#2f7bff', emoji: [ '📱', '🛋️', '🛒' ],
        cards: {
            what: 'The camera is the next storefront.',
            how: [ 'Phone camera', 'True-to-scale 3D', 'Your room', 'Add to cart' ],
            why: 'People want to see it in their room first. AR for 400M+ shoppers.'
        }
    }),
    project('flipkart-labs', {
        title: 'Flipkart Labs', titleSmall: [ 'Flipkart', 'Labs' ], url: 'https://www.flipkart.com',
        attributes: { role: [ 'Head of Product', '& Innovation' ], at: 'Flipkart' },
        color: '#ffb400', emoji: [ '🧪', '🛍️', '🌍' ],
        cards: {
            what: 'A lab for bets too early for the core business.',
            how: [ 'Idea', 'Prototype', 'Real shoppers', 'Scale or stop' ],
            why: 'Flipverse drew 750,000+ people from 100 countries.'
        }
    }),
    project('sentient', {
        title: 'Sentient', titleSmall: [ 'Sentient' ], url: 'https://5aitec.com',
        attributes: { role: [ 'Head of', 'AI Platform' ], at: 'Founding team' },
        color: '#ff7ac3', emoji: [ '🧠', '🔓', '🛠️' ],
        cards: {
            what: 'Open-source reasoning models that pay their builders.',
            how: [ 'Model', 'Reasoner', 'Platform', 'Builders' ],
            why: 'Intelligence this important should not come only from closed labs.'
        }
    }),
    project('spuddish', {
        title: 'Spuddish', titleSmall: [ 'Spuddish' ], url: 'https://5aitec.com',
        attributes: { role: 'Investor' },
        color: '#c98a3c', emoji: [ '🥔', '🌱', '🚀' ],
        cards: {
            what: 'How I invest. Seed and earlier.',
            how: [ 'Idea', 'First product', 'First buyer', 'Repeatable motion' ],
            why: 'Fun tech, to make tech fun. Run partly by agents, partly by potatoes.'
        }
    }),
    project('omvara', {
        title: 'Omvara', titleSmall: [ 'Omvara' ], url: 'https://omvara.ngo',
        attributes: { role: 'Founder', at: [ 'Bangalore', 'Coimbatore' ] },
        color: '#47c97a', emoji: [ '🍛', '🐕', '🏠' ],
        cards: {
            what: 'Food, shelter, medicine and animal rescue.',
            how: [ 'Self-funded', 'No outside capital', 'Hands on the ground' ],
            why: '50,000+ meals served, and counting.'
        }
    }),
]

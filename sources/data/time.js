// Book time with Sai. One place to change the calendar, the city and the topics.
export default {
    // Google Calendar appointment schedule. Real slots, real invites.
    scheduleUrl: 'https://calendar.google.com/calendar/u/0/appointments/schedules/AcZssZ2lD3dHgIvXSsOJJADKT1CIdgDL7BdZR_cByLPhCLwstZyEXA7XZaA2SN4OGr2bbeW7IUSll5FX?gv=true',

    // Where Sai's day runs from
    city: 'bangalore',
    timeZone: 'Asia/Kolkata',

    // Hours Sai is usually around, in his own time (24h)
    openFrom: 10,
    openTo: 21,

    topics: [
        { id: 'build', emoji: '🛠', label: 'build something with AI', note: 'Want to build something with AI.', about: 'We\'ll talk about building with AI.' },
        { id: 'shopos', emoji: '🛍', label: 'ShopOS for my brand', note: 'Want ShopOS for my brand.', about: 'We\'ll talk ShopOS for your brand.' },
        { id: 'pitch', emoji: '🌱', label: 'pitch me, i invest', note: 'Pitching my startup.', about: 'Bring the deck. Or just the story.' },
        { id: 'glasses', emoji: '👓', label: 'open-source glasses', note: 'Curious about the open-source glasses.', about: 'We\'ll nerd out on the glasses.' },
        { id: 'hi', emoji: '👋', label: 'just say hi', note: 'Just saying hi.', about: 'We\'ll just say hi. Love that.' },
    ]
}

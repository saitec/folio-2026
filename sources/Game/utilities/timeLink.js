// Did the visitor come to book time? time.5aitec.com, #time, #book or ?time all count.
export function isTimeLink()
{
    if(isTimeOnly())
        return true

    try
    {
        if(/^time\./i.test(location.hostname))
            return true

        if(/^#\/?(time|book)/i.test(location.hash))
            return true

        const params = new URLSearchParams(location.search)
        return params.has('time') || params.has('book')
    }
    catch(error)
    {
        return false
    }
}

// The slim booking site: no menu, no map, a small ring to drive in, one pane to book.
export function isTimeOnly()
{
    if(import.meta.env.VITE_TIME_ONLY)
        return true

    try
    {
        return /^time\./i.test(location.hostname)
    }
    catch(error)
    {
        return false
    }
}

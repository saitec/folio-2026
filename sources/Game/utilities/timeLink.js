// Did the visitor come to book time? time.5aitec.com, #time, #book or ?time all count.
export function isTimeLink()
{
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

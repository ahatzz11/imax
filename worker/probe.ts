// Files that vulnerability scanners ask for and this site never serves. Answering them without
// a binding call means a scanner that hangs up early can't log "Network connection lost".
const PROBE =
  /\/\.(?!well-known(?:\/|$))|\.(?:env|git|php\d?|sql|bak|aspx?|jsp)(?:[./~_-]|$)|^\/(?:wp-(?:admin|content|includes)|cgi-bin)(?:\/|$)/i;

export const isProbe = (pathname: string): boolean => PROBE.test(pathname);

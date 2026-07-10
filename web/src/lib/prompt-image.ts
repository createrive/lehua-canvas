export function promptImageUrl(url: string) {
    const value = url.trim();
    if (!/^https?:\/\//i.test(value)) return value;
    return `/api/image-proxy?url=${encodeURIComponent(value)}`;
}

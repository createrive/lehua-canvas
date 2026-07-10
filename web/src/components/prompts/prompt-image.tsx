import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";

import { promptImageUrl } from "@/lib/prompt-image";

export function PromptImage({ src, alt, className, eager = false }: { src: string; alt: string; className?: string; eager?: boolean }) {
    const proxied = promptImageUrl(src);
    const [currentSrc, setCurrentSrc] = useState(proxied);
    const [failed, setFailed] = useState(!src);

    useEffect(() => {
        setCurrentSrc(proxied);
        setFailed(!src);
    }, [proxied, src]);

    if (failed)
        return (
            <span className={`flex items-center justify-center bg-stone-100 text-stone-400 dark:bg-stone-900 dark:text-stone-600 ${className || ""}`} role="img" aria-label={`${alt}预览图不可用`}>
                <ImageOff className="size-6" />
            </span>
        );

    return (
        <img
            src={currentSrc}
            alt={alt}
            className={className}
            loading={eager ? "eager" : "lazy"}
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => {
                if (currentSrc !== src && src) setCurrentSrc(src);
                else setFailed(true);
            }}
        />
    );
}

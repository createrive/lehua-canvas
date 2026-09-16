import { useCallback, useEffect, useRef, useState } from "react";

/** 拖的是文件还是网页上的图片/文字。dragover 阶段读不到 files，只能看 types。 */
function draggingFiles(transfer: DataTransfer | null) {
    return Array.from(transfer?.types || []).includes("Files");
}

/**
 * 把系统文件管理器（以及 Chrome 下载栏、多数聊天软件）里拖出来的文件接进某个区域。
 *
 * 两个坑：dragenter / dragleave 在区域内部的每个子元素之间都会成对触发，所以进出要用计数器
 * 记，用布尔值的话鼠标从缩略图挪到空白处高亮就灭了；另外拖歪了落在区域外面时，浏览器默认会
 * 直接打开这个文件、把整个页面顶掉，比没接住更糟，所以在 window 上兜一层 preventDefault。
 * 只兜带文件的拖拽——把选中的文字拖进输入框是浏览器自带的功能，不该被一起挡掉。
 */
export function useFileDrop(onFiles: (files: File[]) => void) {
    const [dragging, setDragging] = useState(false);
    const depth = useRef(0);

    useEffect(() => {
        const swallow = (event: DragEvent) => {
            if (draggingFiles(event.dataTransfer)) event.preventDefault();
        };
        window.addEventListener("dragover", swallow);
        window.addEventListener("drop", swallow);
        return () => {
            window.removeEventListener("dragover", swallow);
            window.removeEventListener("drop", swallow);
        };
    }, []);

    const onDragEnter = useCallback((event: React.DragEvent) => {
        if (!draggingFiles(event.dataTransfer)) return;
        depth.current += 1;
        setDragging(true);
    }, []);

    const onDragOver = useCallback((event: React.DragEvent) => {
        if (!draggingFiles(event.dataTransfer)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
    }, []);

    const onDragLeave = useCallback((event: React.DragEvent) => {
        if (!draggingFiles(event.dataTransfer)) return;
        depth.current = Math.max(0, depth.current - 1);
        if (!depth.current) setDragging(false);
    }, []);

    const onDrop = useCallback(
        (event: React.DragEvent) => {
            if (!draggingFiles(event.dataTransfer)) return;
            event.preventDefault();
            depth.current = 0;
            setDragging(false);
            const files = Array.from(event.dataTransfer.files);
            if (files.length) onFiles(files);
        },
        [onFiles],
    );

    return { dragging, dropHandlers: { onDragEnter, onDragOver, onDragLeave, onDrop } };
}

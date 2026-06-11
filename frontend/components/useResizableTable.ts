"use client";

import { useState, useRef, useEffect, useCallback } from "react";

export function useResizableTable(columnCount: number) {
  const tableRef = useRef<HTMLTableElement>(null);
  const [widths, setWidths] = useState<number[]>([]);
  const isInitialized = useRef(false);

  // Function to initialize column widths based on actual bounding box size
  const initializeWidths = useCallback(() => {
    if (!tableRef.current) return;
    const ths = tableRef.current.querySelectorAll("thead th");
    if (ths.length > 0) {
      const initialWidths = Array.from(ths).map(
        (th) => th.getBoundingClientRect().width
      );
      if (initialWidths.every((w) => w > 0)) {
        setWidths(initialWidths);
        isInitialized.current = true;
      }
    }
  }, []);

  // Try to initialize on mount and whenever columnCount changes
  useEffect(() => {
    isInitialized.current = false;
    setWidths([]);
    
    // We defer to ensure layout has occurred
    const timer = setTimeout(() => {
      initializeWidths();
    }, 100);

    return () => clearTimeout(timer);
  }, [columnCount, initializeWidths]);

  // Fallback check: if widths are still empty, try to initialize on ResizeObserver trigger
  useEffect(() => {
    if (isInitialized.current || !tableRef.current) return;
    const observer = new ResizeObserver(() => {
      if (!isInitialized.current) {
        initializeWidths();
      }
    });
    observer.observe(tableRef.current);
    return () => observer.disconnect();
  }, [initializeWidths]);

  const activeDragIndex = useRef<number | null>(null);
  const startX = useRef<number>(0);
  const startWidth = useRef<number>(0);

  const handleMouseDown = useCallback((e: React.MouseEvent, index: number) => {
    e.preventDefault();
    
    // If not initialized yet, initialize widths now
    if (!isInitialized.current || widths.length === 0) {
      if (tableRef.current) {
        const ths = tableRef.current.querySelectorAll("thead th");
        const initialWidths = Array.from(ths).map((th) => th.getBoundingClientRect().width);
        if (initialWidths.every((w) => w > 0)) {
          setWidths(initialWidths);
          isInitialized.current = true;
          startWidth.current = initialWidths[index];
        } else {
          startWidth.current = widths[index] || 150;
        }
      } else {
        startWidth.current = widths[index] || 150;
      }
    } else {
      const ths = tableRef.current?.querySelectorAll("thead th");
      if (ths && ths[index]) {
        startWidth.current = ths[index].getBoundingClientRect().width;
      } else {
        startWidth.current = widths[index] || 150;
      }
    }

    activeDragIndex.current = index;
    startX.current = e.clientX;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (activeDragIndex.current === null) return;
      const deltaX = moveEvent.clientX - startX.current;
      // Set a minimum width of 40px so the column doesn't disappear
      const newWidth = Math.max(40, startWidth.current + deltaX);

      setWidths((prev) => {
        const next = [...prev];
        next[activeDragIndex.current!] = newWidth;
        return next;
      });
    };

    const handleMouseUp = () => {
      activeDragIndex.current = null;
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }, [widths]);

  return {
    tableRef,
    widths,
    handleMouseDown,
  };
}

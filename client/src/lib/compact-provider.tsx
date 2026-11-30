import { createContext, useContext, ReactNode, useState, useEffect, useCallback } from "react";

type CompactContextType = {
  isCompact: boolean;
  setIsCompact: (value: boolean) => void;
  toggleCompact: () => void;
};

const CompactContext = createContext<CompactContextType | undefined>(undefined);

export function CompactProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [preference, setIsCompact] = useState<boolean | null>(null);

  useEffect(() => {
    setIsCompact(localStorage.getItem("isCompact") !== "false");
  }, []);

  useEffect(() => {
    if (preference !== null) localStorage.setItem("isCompact", JSON.stringify(preference));
  }, [preference]);

  const toggleCompact = useCallback(() => {
    setIsCompact((prev) => !(prev ?? true));
  }, []);

  const value = {
    isCompact: preference ?? true,
    setIsCompact,
    toggleCompact
  };

  return (
    <CompactContext.Provider value={value}>
      {children}
    </CompactContext.Provider>
  );
}

export function useCompact() {
  const context = useContext(CompactContext);
  if (context === undefined) {
    throw new Error("useCompact must be used within a CompactProvider");
  }
  return context;
}

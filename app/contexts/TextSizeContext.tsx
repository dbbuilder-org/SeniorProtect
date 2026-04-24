import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = '@seniorprotect:textSizeStep';

// 5 steps: 0=Normal, 1-4=progressively larger
const SCALE_FACTORS = [1.0, 1.15, 1.3, 1.45, 1.6];
const STEP_LABELS = ['Normal', 'Large', 'Larger', 'Very Large', 'Largest'];

interface TextSizeContextType {
  step: number;
  scale: number;
  label: string;
  setStep: (step: number) => void;
}

const TextSizeContext = createContext<TextSizeContextType>({
  step: 0,
  scale: 1.0,
  label: 'Normal',
  setStep: () => {},
});

export function TextSizeProvider({ children }: { children: React.ReactNode }) {
  const [step, setStepState] = useState(0);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((val) => {
      if (val !== null) {
        const parsed = parseInt(val, 10);
        if (parsed >= 0 && parsed < SCALE_FACTORS.length) {
          setStepState(parsed);
        }
      }
    });
  }, []);

  const setStep = useCallback((newStep: number) => {
    const clamped = Math.max(0, Math.min(newStep, SCALE_FACTORS.length - 1));
    setStepState(clamped);
    AsyncStorage.setItem(STORAGE_KEY, String(clamped));
  }, []);

  return (
    <TextSizeContext.Provider
      value={{
        step,
        scale: SCALE_FACTORS[step],
        label: STEP_LABELS[step],
        setStep,
      }}
    >
      {children}
    </TextSizeContext.Provider>
  );
}

export function useTextSize() {
  return useContext(TextSizeContext);
}

export { SCALE_FACTORS, STEP_LABELS };

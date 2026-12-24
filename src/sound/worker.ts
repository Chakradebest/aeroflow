import { render } from './synth';

onmessage = ({ data }: MessageEvent<{ name: string; rate: number }>) => {
  try {
    const { rate, ears } = render(data.name, data.rate);
    postMessage({ name: data.name, rate, ears }, { transfer: ears.map((ear) => ear.buffer) });
  } catch (error) {
    postMessage({ name: data.name, error: String(error) });
  }
};

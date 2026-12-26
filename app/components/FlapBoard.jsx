'use client';
import { useEffect, useRef, useState } from 'react';
import { sound } from '@/lib/sounds';

const AL = 'АБВГДЕЖЗИКЛМНОПРСТУФХЦЧШЩЫЭЮЯ';

export default function FlapBoard({ board, completed, word, accent, dimmed }) {
  const [scramble, setScramble] = useState(null);
  const prev = useRef(board.length);

  useEffect(() => {
    if (board.length > prev.current) {
      const step = board[board.length - 1];
      let ticks = 0;
      const iv = setInterval(() => {
        ticks++;
        sound.flap();
        if (ticks >= 12) { clearInterval(iv); setScramble(null); }
        else setScramble({ cell: step.cell, ch: AL[Math.floor(Math.random() * AL.length)] });
      }, 50);
      prev.current = board.length;
      return () => clearInterval(iv);
    }
    prev.current = board.length;
  }, [board]);

  if (completed && word) {
    return (
      <div className="done-block">
        <div className="word-row">
          {[...word].map((ch, i) => (
            <div className="word-tile" key={i} style={{ '--acc': accent, animationDelay: `${i * 70}ms` }}>{ch}</div>
          ))}
        </div>
        <span className="stamp">ПРОЙДЕНО ✓</span>
      </div>
    );
  }

  return (
    <div className={`flap-grid ${dimmed ? 'dimmed' : ''}`}>
      {[...Array(15)].map((_, i) => {
        const filled = board.find(b => b.cell === i);
        const scr = scramble && scramble.cell === i;
        const ch = scr ? scr.ch : (filled ? filled.letter : null);
        return (
          <div key={i} className={`flap ${ch ? 'filled' : 'empty'} ${scr ? 'scrambling' : ''}`}>
            <span className="ch" key={ch || 'empty'}>{ch || '✦'}</span>
          </div>
        );
      })}
    </div>
  );
}
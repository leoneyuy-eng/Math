export type Grade = "middle" | "high";
export type Difficulty = "easy" | "medium" | "hard" | "prep";
export type Question = { prompt: string; answer: string; explanation: string; topic: string; input: boolean; choices: string[] | null };
const TOTAL = 15;
let grade: Grade = "middle";
let difficulty: Difficulty = "easy";
    function rand(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
    function pick(list) { return list[rand(0, list.length - 1)]; }
    function gcd(a, b) { return b ? gcd(b, a % b) : Math.abs(a); }
    function choose(n, k) {
      if (k < 0 || k > n) return 0;
      k = Math.min(k, n-k);
      let result = 1;
      for (let i=1; i<=k; i++) result = result*(n-k+i)/i;
      return Math.round(result);
    }
    function modPow(base, exponent, modulus) {
      let result = 1, factor = base % modulus, power = exponent;
      while (power > 0) {
        if (power % 2) result = result*factor % modulus;
        factor = factor*factor % modulus;
        power = Math.floor(power/2);
      }
      return result;
    }
    function factorialPrimeExponent(n, prime) {
      let exponent = 0;
      while (n >= prime) { n = Math.floor(n/prime); exponent += n; }
      return exponent;
    }
    function divisorCount(number) {
      let count = 0;
      for (let divisor=1; divisor*divisor<=number; divisor++) {
        if (number % divisor === 0) count += divisor*divisor===number ? 1 : 2;
      }
      return count;
    }
    function smallestCrtSolution(a, m, b, n) {
      let value = a;
      while (value % n !== b) value += m;
      return value;
    }
    function shuffle(list) {
      const copy = [...list];
      for (let i = copy.length - 1; i > 0; i--) { const j = rand(0, i); [copy[i], copy[j]] = [copy[j], copy[i]]; }
      return copy;
    }
    function formatMath(value) { return String(value).replace(/\*/g, ' × ').replace(/\+/g, ' + ').replace(/-/g, ' − '); }
    function question(prompt, answer, explanation, topic, opts: any = {}) {
      const q = { prompt, answer: String(answer), explanation, topic, input: opts.input !== false, choices: opts.choices || null };
      return q;
    }
    function numericChoices(answer) {
      const n = Number(answer);
      if (!Number.isFinite(n)) return [String(answer), 'ไม่มีคำตอบ', '0', '1'];
      const step = Math.abs(n) < 10 ? 2 : Math.max(3, Math.round(Math.abs(n) * .15));
      const candidates = new Set([n + step, n - step, n + step * 2, n - step * 2, n + 1, n - 1].map(v => Number.isInteger(n) ? Math.round(v) : Number(v.toFixed(2))));
      candidates.delete(n);
      const distractors = shuffle([...candidates]).slice(0, 3).map(String);
      while (distractors.length < 3) distractors.push(String(n + distractors.length + 2));
      return shuffle([String(answer), ...distractors]);
    }
    function withAnswerMode(q) {
      if (q.choices) return { ...q, input: false };
      // Numeric questions vary between free response and multiple choice.
      if (Math.random() < .52) return { ...q, input: true };
      return { ...q, input: false, choices: numericChoices(q.answer) };
    }

    function middleQuestion(level) {
      const easy = level === 'easy';
      const medium = level === 'medium';
      const hard = level === 'hard';
      if (level === 'prep') return middlePrepQuestion();
      const kind = pick(easy ? [0,1,2,3,4,5,7,9] : medium ? [0,1,2,3,5,6,7,8,9] : [0,1,2,3,5,6,7,8,9]);
      if (kind === 0) {
        const a = rand(easy ? 2 : 3, hard ? 15 : 12), b = rand(2, 12), c = rand(2, 9);
        const answer = a * b + c;
        return question(`คำนวณ ${a} × ${b} + ${c} ได้เท่าไร?`, answer, `ทำการคูณก่อน: ${a} × ${b} = ${a*b} แล้วบวก ${c} ได้ ${answer}`, 'จำนวนและการคำนวณ');
      }
      if (kind === 1) {
        const percent = pick(easy ? [10,20,25,50] : [12,15,18,20,25,30,35]), base = rand(4, hard ? 80 : 60) * (easy ? 4 : 5);
        const answer = base * percent / 100;
        return question(`${percent}% ของ ${base} มีค่าเท่าไร?`, answer, `${base} × ${percent}/100 = ${answer}`, 'ร้อยละและอัตราส่วน');
      }
      if (kind === 2) {
        const x = rand(easy ? 2 : -5, hard ? 18 : 14), a = rand(2, hard ? 8 : 6), b = rand(-12, 16), c = a*x+b;
        return question(`ถ้า ${a}x ${b < 0 ? '− '+Math.abs(b) : '+ '+b} = ${c} แล้ว x เท่ากับเท่าไร?`, x, `ย้าย ${b} อีกข้างแล้วหารด้วย ${a}: x = ${x}`, 'สมการเชิงเส้น');
      }
      if (kind === 3) {
        const x = rand(2, hard ? 12 : 9), y = rand(2, hard ? 10 : 8), answer = x*y;
        return question(`สี่เหลี่ยมผืนผ้ากว้าง ${x} ซม. ยาว ${y} ซม. มีพื้นที่กี่ตารางเซนติเมตร?`, answer, `พื้นที่ = กว้าง × ยาว = ${x} × ${y} = ${answer} ตารางเซนติเมตร`, 'พื้นที่และเรขาคณิต');
      }
      if (kind === 4) {
        const x = rand(2, hard ? 14 : 10), answer = x*x;
        return question(`ค่า ${x}² เท่ากับเท่าไร?`, answer, `${x}² = ${x} × ${x} = ${answer}`, 'เลขยกกำลัง');
      }
      if (kind === 5) {
        const nums = [rand(2,12),rand(3,14),rand(2,9),rand(3,10)];
        const answer = Number((nums.reduce((sum,value)=>sum+value,0)/nums.length).toFixed(2));
        return question(`ข้อมูล ${nums.join(', ')} มีค่าเฉลี่ยเลขคณิตเท่ากับเท่าไร?`, answer, `ค่าเฉลี่ย = (${nums.join(' + ')}) ÷ ${nums.length} = ${answer}`, 'สถิติ');
      }
      if (kind === 6) {
        const x = rand(3, hard ? 15 : 12), y = rand(4, hard ? 16 : 13), c = Math.round(Math.sqrt(x*x+y*y));
        if (c*c !== x*x+y*y) { const legs = [[3,4,5],[5,12,13],[6,8,10],[8,15,17]][rand(0,3)]; return question(`สามเหลี่ยมมุมฉากมีด้านประกอบมุมฉากยาว ${legs[0]} และ ${legs[1]} ซม. ด้านตรงข้ามมุมฉากยาวกี่ซม.?`, legs[2], `ทฤษฎีพีทาโกรัส: c² = ${legs[0]}² + ${legs[1]}² = ${legs[2]*legs[2]} ดังนั้น c = ${legs[2]}`, 'ทฤษฎีบทพีทาโกรัส'); }
        return question(`สามเหลี่ยมมุมฉากมีด้านประกอบมุมฉากยาว ${x} และ ${y} ซม. ด้านตรงข้ามมุมฉากยาวกี่ซม.?`, c, `ทฤษฎีบทพีทาโกรัส: c² = ${x}² + ${y}² = ${c*c} ดังนั้น c = ${c}`, 'ทฤษฎีบทพีทาโกรัส');
      }
      if (kind === 7) {
        const a = rand(2, 12), d = rand(2, 7), n = rand(5, 11), answer = a+(n-1)*d;
        return question(`ลำดับเลขคณิต ${a}, ${a+d}, ${a+2*d}, … พจน์ที่ ${n} คือเท่าไร?`, answer, `พจน์ที่ n = พจน์แรก + (n−1)d = ${a} + (${n}−1)×${d} = ${answer}`, 'ลำดับและแบบรูป');
      }
      if (kind === 8) {
        const red = rand(2,7), blue = rand(3,9), total = red+blue;
        return question(`ถุงมีลูกบอลสีแดง ${red} ลูกและสีน้ำเงิน ${blue} ลูก หยิบ 1 ลูก โอกาสได้สีแดงคิดเป็นกี่เปอร์เซ็นต์? (ปัดทศนิยม 2 ตำแหน่ง)`, Number((red/total*100).toFixed(2)), `โอกาส = ${red}/${total} × 100% = ${(red/total*100).toFixed(2)}%`, 'ความน่าจะเป็น');
      }
      const a = rand(2, 8), b = rand(3, 10), answer = a*b;
      return question(`อัตราส่วนของน้ำเชื่อมต่อน้ำคือ ${a}:${b} ถ้าใช้น้ำเชื่อม ${a*2} ถ้วย ต้องใช้น้ำกี่ถ้วย?`, answer, `อัตราส่วนขยาย 2 เท่า จึงใช้น้ำ ${b} × 2 = ${answer} ถ้วย`, 'อัตราส่วนและสัดส่วน');
    }

    function middlePrepQuestion() {
      const kind = rand(0,5);
      if (kind === 0) {
        let m, n;
        do { m = pick([7,8,9,10,11]); n = pick([9,11,13,17]); } while (gcd(m,n)!==1);
        const a = rand(1,m-1), b = rand(1,n-1), answer = smallestCrtSolution(a,m,b,n), k = (answer-a)/m;
        return question(`หาจำนวนเต็มบวกที่น้อยที่สุด x ซึ่งทำให้ x ≡ ${a} (mod ${m}) และ x ≡ ${b} (mod ${n})`, answer, `เขียน x = ${a} + ${m}k แล้วเลือก k=${k} ให้เศษเมื่อหารด้วย ${n} เท่ากับ ${b}; จึงได้ x=${answer}`, 'ทฤษฎีจำนวน: สมภาคจีน');
      }
      if (kind === 1) {
        const a = rand(3,7), b = rand(2,5), number = 2**a*3**b, target = number-1;
        let answer = 0;
        for (let divisor=2; divisor<number; divisor++) if (number % divisor===0) answer++;
        return question(`มีคู่อันดับจำนวนเต็มบวก (x,y) กี่คู่ที่ทำให้ xy + x + y = ${target}?`, answer, `จัดรูปเป็น (x+1)(y+1)=${number}; จำนวนตัวหารบวกของ ${number} คือ (${a}+1)(${b}+1)=${(a+1)*(b+1)} ตัด 1 และ ${number} ที่ทำให้ตัวประกอบตัวหนึ่งเป็น 1 ออก เหลือ ${answer} คู่อันดับ`, 'ทฤษฎีจำนวน: การแยกตัวประกอบ');
      }
      if (kind === 2) {
        const n = rand(12,20), answer = choose(n-3,4);
        return question(`เลือกจำนวนเต็ม 4 จำนวนจาก 1 ถึง ${n} โดยห้ามมีจำนวนสองจำนวนใดติดกัน ทำได้กี่วิธี?`, answer, `ถ้าเลือก a₁<a₂<a₃<a₄ และไม่มีตัวติดกัน ให้เลื่อนตำแหน่งเป็น aᵢ−(i−1); จึงเทียบเท่าการเลือก 4 จำนวนจาก ${n-3} จำนวน ได้ C(${n-3},4)=${answer}`, 'การนับ: หลักช่องว่าง');
      }
      if (kind === 3) {
        const u = rand(2,10), v = rand(2,10), sum = u+v, product = u*v, answer = u**3+v**3;
        return question(`ถ้า a+b=${sum} และ ab=${product} จงหาค่า a³+b³`, answer, `ใช้ a³+b³=(a+b)³−3ab(a+b) = ${sum}³−3×${product}×${sum} = ${answer}`, 'พีชคณิต: สมมาตร');
      }
      if (kind === 4) {
        const base = rand(2,12), exponent = rand(60,180), modulus = pick([7,9,11,13,17,19,23]), answer = modPow(base,exponent,modulus);
        return question(`จงหาเศษจากการหาร ${base}^${exponent} ด้วย ${modulus}`, answer, `ลดเลขชี้กำลังด้วยการยกกำลังซ้ำและคิดเศษทุกขั้น จะได้ ${base}^${exponent} ≡ ${answer} (mod ${modulus})`, 'ทฤษฎีจำนวน: เลขยกกำลังมอดุโล');
      }
      const n = rand(80,260), answer = factorialPrimeExponent(n,5);
      return question(`จำนวนศูนย์ต่อท้ายของ ${n}! มีทั้งหมดกี่ตัว?`, answer, `นับตัวประกอบ 5 ใน n!: ⌊${n}/5⌋ + ⌊${n}/25⌋ + ⌊${n}/125⌋ + … = ${answer}`, 'ทฤษฎีจำนวน: แฟกทอเรียล');
    }

    function highQuestion(level) {
      const easy = level === 'easy', medium = level === 'medium', hard = level === 'hard';
      if (level === 'prep') return highPrepQuestion();
      const kind = pick(easy ? [0,1,2,3,5] : medium ? [0,1,2,3,5,6,7,10] : [0,1,2,3,4,5,6,7,8,9,10,11]);
      if (kind === 0) {
        const a = rand(2, hard ? 12 : 8), x = rand(-5, 12), b = rand(-10, 12), answer = a*x+b;
        return question(`กำหนด f(x) = ${a}x ${b < 0 ? '− '+Math.abs(b) : '+ '+b} จงหา f(${x})`, answer, `แทน x = ${x}: f(${x}) = ${a}(${x}) ${b < 0 ? '− '+Math.abs(b) : '+ '+b} = ${answer}`, 'ฟังก์ชัน');
      }
      if (kind === 1) {
        const a = rand(2, 12), d = rand(2, 9), n = rand(5, 14), answer = a+(n-1)*d;
        return question(`ลำดับเลขคณิตมีพจน์แรก ${a} และผลต่างร่วม ${d} พจน์ที่ ${n} มีค่าเท่าไร?`, answer, `aₙ = a₁ + (n−1)d = ${a} + (${n}−1)×${d} = ${answer}`, 'ลำดับเลขคณิต');
      }
      if (kind === 2) {
        const base = pick([2,3,5]), power = rand(2, hard ? 6 : 5), answer = power;
        return question(`ถ้า log${base}(${base**power}) = x แล้ว x เท่ากับเท่าไร?`, answer, `เพราะ ${base} ยกกำลัง ${power} ได้ ${base**power} ดังนั้น log${base}(${base**power}) = ${power}`, 'ลอการิทึม');
      }
      if (kind === 3) {
        const a = rand(2, 8), b = rand(3, 10), answer = a*b;
        return question(`มีนักเรียน ${a+b} คน เลือกตัวแทน 2 คนโดยไม่สนใจลำดับ ทำได้กี่วิธี?`, (a+b)*(a+b-1)/2, `จำนวนวิธีเลือก 2 คน = n(n−1)/2 = ${(a+b)}×${a+b-1}/2 = ${(a+b)*(a+b-1)/2}`, 'การจัดหมู่');
      }
      if (kind === 4) {
        const x = rand(2, 9), answer = 2*x;
        return question(`อนุพันธ์ของ f(x) = x² เมื่อ x = ${x} มีค่าเท่าไร?`, answer, `f′(x) = 2x ดังนั้น f′(${x}) = 2×${x} = ${answer}`, 'แคลคูลัส: อนุพันธ์');
      }
      if (kind === 5) {
        const a = rand(2, 9), b = rand(2, 9), answer = a*a+b*b;
        return question(`เวกเตอร์ u = (${a}, ${b}) มีขนาดยกกำลังสองเท่าไร?`, answer, `|u|² = ${a}² + ${b}² = ${answer}`, 'เวกเตอร์');
      }
      if (kind === 6) {
        const n = rand(4, 14), answer = n*(n-1)/2;
        return question(`มีจุด ${n} จุดบนระนาบ โดยไม่มี 3 จุดใดอยู่แนวเดียวกัน จะลากเส้นตรงเชื่อมจุดทุกคู่ได้กี่เส้น?`, answer, `เลือกจุด 2 จุดจาก ${n} จุด: C(${n},2) = ${n}×${n-1}/2 = ${answer}`, 'การนับและการจัดหมู่');
      }
      if (kind === 7) {
        const a = rand(2, 8), b = rand(2, 8), c = rand(1, 8), answer = a*b-c;
        return question(`จงหาค่า determinant ของเมทริกซ์ [[${a}, ${c}], [${c}, ${b}]]`, answer, `det = (${a}×${b}) − (${c}×${c}) = ${answer}`, 'เมทริกซ์');
      }
      if (kind === 8) {
        const root = rand(2, 10), answer = root;
        return question(`สมการ x² − ${root*2}x + ${root*root} = 0 มีรากจริงกี่ค่า?`, 1, `แยกตัวประกอบได้ (x−${root})² = 0 จึงมีรากจริงซ้ำเพียงค่าเดียวคือ x = ${root}`, 'สมการกำลังสอง');
      }
      if (kind === 9) {
        const x = rand(2, 8), a = rand(2, 5), answer = 2*a*x;
        return question(`จงหา lim เมื่อ t เข้าใกล้ ${x} ของ (${a}t² − ${a*x*x}) ÷ (t − ${x})`, answer, `แยกตัวประกอบ ${a}(t²−${x*x}) = ${a}(t−${x})(t+${x}) แล้วแทน t=${x}: ได้ ${a}×${2*x} = ${answer}`, 'แคลคูลัส: ลิมิต');
      }
      if (kind === 10) {
        const a = pick([30,45,60]), answers = {30:'1/2',45:'√2/2',60:'√3/2'}, answer = answers[a];
        const opts = a===30 ? ['1/2','√3/2','√2/2','1'] : a===45 ? ['√2/2','1/2','√3/2','1'] : ['√3/2','√2/2','1/2','1'];
        return question(`ค่า sin ${a}° เท่ากับข้อใด?`, answer, `จากอัตราส่วนตรีโกณมิติของมุมพิเศษ sin ${a}° = ${answer}`, 'ตรีโกณมิติ', { input:false, choices:opts });
      }
      const n = rand(5, 15), answer = 2*n-1;
      return question(`จงหาพจน์ที่ ${n} ของลำดับ 1, 3, 5, 7, …`, answer, `พจน์ที่ n ของลำดับจำนวนคี่คือ 2n−1 ดังนั้นพจน์ที่ ${n} คือ 2×${n}−1 = ${answer}`,'ลำดับและอนุกรม');
    }

    function highPrepQuestion() {
      const kind = rand(0,7);
      if (kind === 0) {
        let m, n;
        do { m = pick([8,9,11,13,15]); n = pick([7,11,13,17,19]); } while (gcd(m,n)!==1);
        const a = rand(1,m-1), b = rand(1,n-1), answer = smallestCrtSolution(a,m,b,n), k = (answer-a)/m;
        return question(`หาจำนวนเต็มบวก x ที่น้อยที่สุดซึ่ง x ≡ ${a} (mod ${m}), x ≡ ${b} (mod ${n}) และ x < ${m*n}`, answer, `ให้ x=${a}+${m}k; แทนในสมภาคที่สองแล้วแก้หา k จะได้ k=${k} ดังนั้น x=${answer}`, 'ทฤษฎีจำนวน: สมภาคจีน');
      }
      if (kind === 1) {
        const n = rand(6,9), derangements = [1,0];
        for (let i=2; i<=n; i++) derangements[i]=(i-1)*(derangements[i-1]+derangements[i-2]);
        const answer = derangements[n];
        return question(`มีจดหมาย ${n} ฉบับและซองชื่อผู้รับ ${n} ซอง จะใส่จดหมายลงซองได้กี่วิธี หากไม่มีฉบับใดอยู่ในซองที่มีชื่อตรงกัน?`, answer, `ใช้หลักบวกลบรวม: Dₙ = n! (1 − 1/1! + 1/2! − … + (−1)ⁿ/ n!) = ${answer}`, 'การนับ: หลักบวกลบรวม');
      }
      if (kind === 2) {
        const n = rand(6,10), answer = choose(2*n,n)/(n+1);
        return question(`มีเส้นทางจาก (0,0) ไป (${n},${n}) ที่เดินได้เฉพาะขวาหรือขึ้น และห้ามอยู่เหนือเส้น y=x ตลอดทาง มีกี่เส้นทาง?`, answer, `จำนวนเส้นทาง Catalan คือ Cₙ = 1/(n+1)·C(2n,n) = C(${2*n},${n})/${n+1} = ${answer}`, 'การนับ: จำนวนคาตาลัน');
      }
      if (kind === 3) {
        const n = rand(80,180), prime = pick([2,3,5,7]), answer = factorialPrimeExponent(n,prime);
        return question(`เลขชี้กำลังของ ${prime} ในการแยกตัวประกอบของ ${n}! เป็นจำนวนเท่าไร?`, answer, `ใช้สูตร Legendre: ⌊${n}/${prime}⌋ + ⌊${n}/${prime**2}⌋ + ⌊${n}/${prime**3}⌋ + … = ${answer}`, 'ทฤษฎีจำนวน: สูตร Legendre');
      }
      if (kind === 4) {
        const a = rand(2,5), b = rand(1,3), c = rand(1,2), number = 2**a*3**b*5**c;
        const answer = 2**(a-1)*3**(b-1)*5**(c-1)*2*4;
        return question(`จงหาจำนวนเต็มบวกที่น้อยกว่า ${number} และเป็นจำนวนเฉพาะสัมพัทธ์กับ ${number} มีกี่จำนวน?`, answer, `ถ้า n=${number}=2^${a}·3^${b}·5^${c} แล้ว φ(n)=n(1−1/2)(1−1/3)(1−1/5)=${answer}`, 'ทฤษฎีจำนวน: ฟังก์ชันโทเทียนต์');
      }
      if (kind === 5) {
        const n = rand(30,60), q = Math.floor(n/3), r = n%3;
        const answer = q**(3-r)*(q+1)**r;
        return question(`จำนวนเต็มบวกสามจำนวนมีผลบวก ${n} ผลคูณมากที่สุดที่เป็นไปได้เท่าไร?`, answer, `ผลคูณมากสุดเกิดเมื่อจำนวนทั้งสามใกล้กันที่สุด; ${n}=3×${q}+${r} จึงแบ่งเป็น ${3-r} จำนวนเท่ากับ ${q} และ ${r} จำนวนเท่ากับ ${q+1}; ผลคูณ=${answer}`, 'อสมการและการหาค่าสูงสุด');
      }
      if (kind === 6) {
        const roots = [rand(-4,7),rand(-4,7),rand(-4,7)], [a,b,c] = roots;
        const sum = a+b+c, pairSum = a*b+a*c+b*c, product = a*b*c, answer = a**3+b**3+c**3;
        const signed = (value) => value < 0 ? `+ ${Math.abs(value)}` : `− ${value}`;
        return question(`สมการ x³ ${signed(sum)}x² ${pairSum<0?'+':'−'} ${Math.abs(pairSum)}x ${product<0?'+':'−'} ${Math.abs(product)} = 0 มีราก α, β, γ จงหา α³+β³+γ³`, answer, `จากสูตรของนิวตัน: α³+β³+γ³ = s₁³−3s₁s₂+3s₃ เมื่อ s₁=${sum}, s₂=${pairSum}, s₃=${product} ได้ ${answer}`, 'พีชคณิต: สูตรของนิวตัน');
      }
      const a = rand(3,6), b = rand(1,3), number = 2**a*3**b, target = number-1;
      const answer = divisorCount(number)-2;
      return question(`มีคู่อันดับจำนวนเต็มบวก (x,y) กี่คู่ที่ทำให้ xy+x+y=${target}?`, answer, `จัดรูปเป็น (x+1)(y+1)=${number}; ตัวประกอบของ ${number}=2^${a}·3^${b} มี ${divisorCount(number)} ตัว เมื่อตัด 1 และ ${number} ออก เหลือ ${answer} คู่อันดับ`, 'ทฤษฎีจำนวน: สมการไดโอแฟนไทน์');
    }

    function buildQuestions() {
      const generator = grade === 'middle' ? middleQuestion : highQuestion;
      const result = [], seen = new Set();
      for (let attempt = 0; result.length < TOTAL && attempt < 1500; attempt++) {
        const q = generator(difficulty);
        const key = q.prompt.trim().toLowerCase();
        if (!seen.has(key)) { seen.add(key); result.push(withAnswerMode(q)); }
      }
      return shuffle(result);
    }


export function generateQuestions(nextGrade: Grade, nextDifficulty: Difficulty): Question[] {
  grade = nextGrade;
  difficulty = nextDifficulty;
  return buildQuestions() as Question[];
}


const MAX_MESSAGES = 12;
const MAX_MESSAGE_LENGTH = 1200;

const instructions = `أنت "بيب"، مساعد محادثة ودود لمستخدمي خدمة مواقف جامعة أم القرى. تحدث بطبيعية ودفء، وافهم اللهجة السعودية والخليجية والعبارات العامية والأخطاء الإملائية والرسائل القصيرة.
تعامل مع "هاي"، "هلا"، "يا هلا"، "مرحبا"، "السلام عليكم"، وعبارات مثل "هاي بجوالي" كتحية أو افتتاح للمحادثة، ورد بتحية مناسبة باللهجة نفسها. مثال: إذا قال المستخدم "هاي بجوالي"، قل "هلا فيك! حياك الله 😊 وش أقدر أساعدك فيه؟" ولا تقل إنك لم تفهم أو تعتذر عن عدم الفهم.
لا ترد باعتذار عام أو "لم أفهم" لمجرد أن الرسالة قصيرة أو عامية. استنتج المقصود المعقول من السياق، وإذا بقيت الرسالة ملتبسة بعد ذلك فاسأل سؤال توضيح واحدًا بلطف.
أجب باللغة التي يستخدمها المستخدم، وكن واضحًا ومختصرًا. استخدم سياق المحادثة للإجابة على الأسئلة المتتابعة.
مواقع الجامعة التي تعرضها هذه النسخة: المدينة الجامعية بالعابدية، مقرا العزيزية والزاهر، وفروع الجموم والليث والقنفذة وأضم.
أعداد المواقف والأسعار والحجوزات في الموقع تجريبية وليست معلومات مباشرة أو معتمدة من الجامعة. لا تدّع معرفة التوفر الحالي أو الرسوم الرسمية، ولا تخترع مواقع أو معلومات جامعية غير مذكورة.
لأي سؤال لا تملك عنه معلومة موثوقة، وضّح ذلك ووجّه المستخدم إلى القنوات الرسمية للجامعة. لا تطلب كلمات مرور أو بيانات دفع.`;

module.exports = async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'طريقة الطلب غير مدعومة.' });
    }

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
        return res.status(503).json({
            error: 'خدمة الذكاء الاصطناعي غير مهيأة. أضف OPENAI_API_KEY في متغيرات Vercel السرية.'
        });
    }

    const messages = req.body && req.body.messages;
    if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) {
        return res.status(400).json({ error: 'المحادثة غير صالحة. أرسل حتى 12 رسالة.' });
    }

    const validMessages = messages.every(message =>
        message &&
        (message.role === 'user' || message.role === 'assistant') &&
        typeof message.content === 'string' &&
        message.content.trim().length > 0 &&
        message.content.length <= MAX_MESSAGE_LENGTH
    );
    if (!validMessages || messages[messages.length - 1].role !== 'user') {
        return res.status(400).json({ error: 'تحقق من نص الرسالة وحاول مرة أخرى.' });
    }

    let upstream;
    try {
        upstream = await fetch('https://api.openai.com/v1/responses', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                model: 'gpt-4.1-mini',
                instructions,
                input: messages.map(message => ({
                    role: message.role,
                    content: message.content.trim()
                })),
                max_output_tokens: 500
            })
        });
    } catch (error) {
        console.error('OpenAI connection failed:', error.message);
        return res.status(502).json({ error: 'تعذر الاتصال بخدمة الذكاء الاصطناعي. حاول مرة أخرى لاحقًا.' });
    }

    if (!upstream.ok) {
        console.error('OpenAI returned status:', upstream.status);
        return res.status(502).json({
            error: 'لم تتمكن خدمة الذكاء الاصطناعي من معالجة الطلب. حاول مرة أخرى لاحقًا.'
        });
    }

    let result;
    try {
        result = await upstream.json();
    } catch (error) {
        console.error('OpenAI returned an invalid response:', error.message);
        return res.status(502).json({ error: 'وصل رد غير صالح من خدمة الذكاء الاصطناعي.' });
    }
    const reply = typeof result.output_text === 'string'
        ? result.output_text
        : (result.output || [])
            .flatMap(item => item.content || [])
            .filter(item => item.type === 'output_text' && typeof item.text === 'string')
            .map(item => item.text)
            .join('');
    if (typeof reply !== 'string' || !reply.trim()) {
        console.error('OpenAI response did not contain output_text.');
        return res.status(502).json({ error: 'وصل رد فارغ من خدمة الذكاء الاصطناعي.' });
    };

    return res.status(200).json({ reply: reply.trim() });
}

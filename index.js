const TelegramBot = require("node-telegram-bot-api")
const axios = require("axios")
const fs = require("fs").promises
const path = require("path")
require("dotenv").config()

const token = process.env.BOT_TOKEN
const API_URL = process.env.API_URL
const GROUP_ID = process.env.GROUP_ID

const bot = new TelegramBot(token, { polling: true })
const userState = {}
const USERS_FILE = path.join(__dirname, "users.json")

// Fanlar ro'yxati
const directions = [
  "Boshlang'ich ta'lim",
  "Ingliz tili",
  "Matematika",
  "Fizika/Astronomiya",
  "Ona tili va adabiyot",
  "Matematika/fizika",
  "Robototexnika/sun'iy intellekt",
  "Jismoniy tarbiya/kamondan o'q otish",
  "Rus tili",
  "O'zbek tili",
  "Tarix",
  "Musiqa",
  "Informatika",
  "Texnologiya/mental arifmetika",
  "Biologiya",
  "Iqtisod/tadbirkorlik/Geografiya",
  "Kimyo",
  "Xitoy tili",
  "Shaxmat",
  "Arab tili",
]

// JSON bilan ishlash funksiyalari
async function loadUsers() {
  try {
    const data = await fs.readFile(USERS_FILE, "utf8")
    return JSON.parse(data)
  } catch {
    return []
  }
}

async function saveUsers(users) {
  try {
    await fs.writeFile(USERS_FILE, JSON.stringify(users, null, 2), "utf8")
    console.log("✅ users.json muvaffaqqiyatli yangilandi")
  } catch (error) {
    console.error("❌ users.json ni saqlashda xatolik:", error)
  }
}

// API bilan solishtirish va guruhdan chiqarish
async function checkAndRemoveUsers() {
  try {
    console.log("🔍 Userlarni tekshirish boshlandi...")

    const apiResponse = await axios.get(API_URL)
    const apiUsers = apiResponse.data

    const localUsers = await loadUsers()
    const apiTelegramIds = new Set(apiUsers.map((user) => user.telegram_id.toString()))

    const usersToRemove = localUsers.filter((localUser) => !apiTelegramIds.has(localUser.telegram_id.toString()))

    for (const user of usersToRemove) {
      try {
        await bot.banChatMember(GROUP_ID, user.telegram_id)
        await bot.unbanChatMember(GROUP_ID, user.telegram_id)
        console.log(`🚫 User ${user.full_name} (${user.telegram_id}) guruhdan chiqarildi (ban+unban).`)
      } catch (error) {
        console.error(`❌ User ${user.telegram_id} ni chiqarishda xatolik:`, error.message)
      }
    }

    if (usersToRemove.length > 0) {
      const updatedUsers = localUsers.filter((localUser) => apiTelegramIds.has(localUser.telegram_id.toString()))
      await saveUsers(updatedUsers)
      console.log(`🗑 ${usersToRemove.length} ta user JSON fayldan o'chirildi`)
    } else {
      console.log("✅ O'chiriladigan userlar topilmadi")
    }
  } catch (error) {
    console.error("❌ Userlarni tekshirishda xatolik:", error.message)
  }
}

// Unban komandasi (faqat adminlar uchun)
bot.onText(/\/unban (.+)/, async (msg, match) => {
  const chatId = msg.chat.id
  const fromId = msg.from.id

  if (msg.chat.type !== "supergroup" && msg.chat.type !== "group") {
    return bot.sendMessage(chatId, "❌ Bu komanda faqat guruh ichida ishlaydi.")
  }

  try {
    const member = await bot.getChatMember(GROUP_ID, fromId)
    if (member.status !== "administrator" && member.status !== "creator") {
      return bot.sendMessage(chatId, "❌ Sizda bu komandani ishlatish huquqi yo'q.")
    }
  } catch (err) {
    return bot.sendMessage(chatId, "❌ Adminlikni tekshirishda xatolik.")
  }

  const userId = match[1].trim()

  try {
    await bot.unbanChatMember(GROUP_ID, userId)
    bot.sendMessage(chatId, `✅ User <code>${userId}</code> unban qilindi.`, { parse_mode: "HTML" })
    console.log(`User ${userId} guruhdan unban qilindi`)
  } catch (error) {
    console.error("Unban xatolik:", error.message)
    bot.sendMessage(chatId, `❌ User <code>${userId}</code> ni unban qilishda xatolik: ${error.message}`, {
      parse_mode: "HTML",
    })
  }
})

// START komandasi
bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id
  userState[chatId] = { step: "WAITING_FOR_LANGUAGE" }

  const message = `Iltimos, tilni tanlang / Выберите язык:`
  bot.sendMessage(chatId, message, {
    parse_mode: "HTML",
    reply_markup: {
      keyboard: [[{ text: "🇺🇿 O'zbek tili" }, { text: "🇷🇺 Русский язык" }]],
      resize_keyboard: true,
      one_time_keyboard: true,
    },
  })
})

// Asosiy message handler
bot.on("message", async (msg) => {
  const chatId = msg.chat.id
  const text = msg.text?.trim()
  const state = userState[chatId]

  if (!state) return

  // 1. Til tanlash
  if (state.step === "WAITING_FOR_LANGUAGE") {
    if (text.includes("O'zbek tili")) state.lang = "uz"
    else if (text.includes("Русский язык")) state.lang = "ru"
    else return bot.sendMessage(chatId, "❌ Iltimos, tugmalardan foydalaning.")

    const greetingMessage =
      state.lang === "uz"
        ? "Assalomu alaykum! 👋\n\nUSAT Teachers telegram botiga xush kelibsiz!\n\n📝 Iltimos, to'liq F.I.O kiriting:"
        : "Здравствуйте! 👋\n\nДобро пожаловать в телеграм-бот USAT Teachers!\n\n📝 Введите полное Ф.И.О:"

    await bot.sendMessage(chatId, greetingMessage, { parse_mode: "HTML" })
    state.step = "WAITING_FOR_FULLNAME"
    return
  }

  // 2. F.I.O
  if (state.step === "WAITING_FOR_FULLNAME") {
    const fullName = text
    if (fullName.split(" ").length < 3) {
      return bot.sendMessage(
        chatId,
        state.lang === "uz"
          ? "⚠️ F.I.O to'liq kiriting! Masalan: Aliyev Alisher Alisher o'g'li"
          : "⚠️ Введите полное ФИО! Например: Иванов Иван Иванович",
      )
    }

    state.full_name = fullName
    state.step = "WAITING_FOR_PHONE"

    const message = state.lang === "uz" ? "📱 Telefon raqamingizni kiriting:" : "📱 Введите номер телефона:"

    return bot.sendMessage(chatId, message, { reply_markup: { remove_keyboard: true } })
  }

  // 3. Telefon
  if (state.step === "WAITING_FOR_PHONE") {
    if (!/^\+?\d{9,15}$/.test(text)) {
      return bot.sendMessage(
        chatId,
        state.lang === "uz"
          ? "❌ Telefon raqam noto'g'ri formatda!\nMasalan: +998901234567"
          : "❌ Неверный формат номера телефона!\nНапример: +998901234567",
      )
    }

    state.phone_number = text
    state.step = "WAITING_FOR_DIRECTION"

    const message = state.lang === "uz" ? "📚 Faningizni tanlang:" : "📚 Выберите предмет:"

    // Yo'nalishlar keyboard yaratish
    const keyboard = []
    for (let i = 0; i < directions.length; i += 2) {
      keyboard.push(directions.slice(i, i + 2).map((dir) => ({ text: dir })))
    }

    return bot.sendMessage(chatId, message, {
      reply_markup: {
        keyboard: keyboard,
        resize_keyboard: true,
        one_time_keyboard: true,
      },
    })
  }

  // 4. Yo'nalish tanlash
  if (state.step === "WAITING_FOR_DIRECTION") {
    if (!directions.includes(text)) {
      return bot.sendMessage(
        chatId,
        state.lang === "uz"
          ? "❌ Noto'g'ri tanlov. Iltimos, tugmalardan foydalaning."
          : "❌ Неверный выбор. Пожалуйста, используйте кнопки.",
      )
    }

    state.direction = text
    await finishRegistration(msg, state)
  }
})

// Ro'yxatdan o'tishni yakunlash
async function finishRegistration(msg, state) {
  const chatId = msg.chat.id

  try {
    console.log(`${state.full_name} uchun ro'yxatdan o'tish boshlandi...`)

    const userData = {
      telegram_id: msg.from.id,
      full_name: state.full_name,
      phone_number: state.phone_number,
      nickname: msg.from.username || "",
      direction: state.direction,
      checked: false,
      language: state.lang,
    }

    try {
      await axios.post(API_URL, userData)
      console.log("✅ User serverga muvaffaqqiyatli yuborildi")
    } catch (apiError) {
      if (apiError.response?.data?.message?.includes("E11000 duplicate key")) {
        console.log("⚠️ User allaqachon mavjud, yangilanmoqda...")
        // PUT yoki PATCH request yuborish kerak bo'lsa
        try {
          await axios.put(`${API_URL}/${userData.telegram_id}`, userData)
          console.log("✅ User ma'lumotlari yangilandi")
        } catch (updateError) {
          console.error("❌ User yangilashda xatolik:", updateError.message)
        }
      } else {
        console.error("❌ Serverga yuborishda xatolik:", apiError.response?.data || apiError.message)
      }
    }

    try {
      const users = await loadUsers()
      const existingUserIndex = users.findIndex((u) => u.telegram_id === userData.telegram_id)

      if (existingUserIndex === -1) {
        users.push(userData)
        console.log("✅ User users.json ga saqlandi")
      } else {
        users[existingUserIndex] = userData
        console.log("✅ User users.json da yangilandi")
      }

      await saveUsers(users)
    } catch (fileError) {
      console.error("❌ JSON faylga saqlashda xatolik:", fileError.message)
    }

    // Muvaffaqiyat xabari
    const successMessage =
      state.lang === "uz"
        ? `✅ <b>Rahmat, siz muvaffaqqiyatli ro'yxatdan o'tdingiz!</b>\n\n📋 <b>Ma'lumotlaringiz:</b>\n👤 F.I.O: ${state.full_name}\n📱 Telefon: ${state.phone_number}\n📚 Fan: ${state.direction}\n\n<b>Administrator arizangizni ko'rib chiqishi bilan sizga o'qituvchilarning yopiq guruhiga qo'shilishingiz uchun havola yuboramiz.</b>`
        : `✅ <b>Спасибо, вы успешно зарегистрировались!</b>\n\n📋 <b>Ваши данные:</b>\n👤 Ф.И.О: ${state.full_name}\n📱 Телефон: ${state.phone_number}\n📚 Предмет: ${state.direction}\n\n<b>Как только администратор рассмотрит вашу заявку, мы вышлем вам ссылку для присоединения к закрытой группе учителей.</b>`

    await bot.sendMessage(chatId, successMessage, {
      parse_mode: "HTML",
      reply_markup: { remove_keyboard: true },
    })

    console.log("✅ Muvaffaqiyat xabari userga yuborildi")

    // State ni tozalash
    delete userState[chatId]
    console.log("✅ Ro'yxatdan o'tish jarayoni tugallandi")
  } catch (err) {
    console.error("❌ Umumiy xatolik:", err.message)
    const errorMessage =
      state.lang === "uz"
        ? "❌ Xatolik yuz berdi. Iltimos, keyinroq urinib ko'ring."
        : "❌ Произошла ошибка. Пожалуйста, попробуйте позже."

    bot.sendMessage(chatId, errorMessage)
  }
}

// Har 2 daqiqada userlarni tekshirish
setInterval(checkAndRemoveUsers, 2 * 60 * 1000)

console.log("🤖 Teachers bot muvaffaqqiyatli ishga tushdi...")

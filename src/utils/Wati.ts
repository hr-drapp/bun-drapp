import axios, { AxiosInstance } from "axios";
import FormData from "form-data";

export interface WatiTemplateParameter {
  name: string;
  value: string;
}

export interface SendTemplateMessageOptions {
  phone: string;
  templateName: string;
  broadcastName?: string;
  parameters?: WatiTemplateParameter[];
  channelNumber?: string;
}

const DEFAULT_WATI_BASE_URL = process.env.WATI_BASE_URL;
const DEFAULT_WATI_TOKEN = process.env.WATI_TOKEN;

export function normalizeWatiPhone(raw: string): string {
  const digits = `${raw ?? ""}`.replace(/\D/g, "");
  if (/^[6-9]\d{9}$/.test(digits)) {
    return `91${digits}`;
  }
  return digits;
}

class Wati {
  private baseUrl = process.env.WATI_BASE_URL || DEFAULT_WATI_BASE_URL;
  private token = (() => {
    const raw = process.env.WATI_TOKEN || DEFAULT_WATI_TOKEN || "";
    return raw.startsWith("Bearer ") ? raw : `Bearer ${raw}`;
  })();
  private client: AxiosInstance;

  constructor() {
    this.client = axios.create({
      baseURL: this.baseUrl,
      headers: {
        Authorization: this.token,
      },
    });
  }

  public async sendSessionMessage(option: { phone: string; message: string }) {
    try {
      const { phone, message } = option;
      console.log("🚀 ~ Wati Phone Number", phone);
      const form = new FormData();
      form.append("messageText", message);

      const request = await this.client.post(
        `/api/v1/sendSessionMessage/${phone}`,
        form,
        { headers: form.getHeaders() }
      );

      if (!request?.status || !request.data) {
        throw new Error("invalid response");
      }

      const response = request.data;
      console.log("🚀 ~ Wati ~ sendSessionMessage ~ data:", request.data);

      return response;
    } catch (error: any) {
      console.log(
        "error in sending session message: ",
        error?.response?.data || error?.message || error
      );
      return null;
    }
  }

  public async sendTemplateMessage(option: SendTemplateMessageOptions) {
    try {
      const whatsappNumber = normalizeWatiPhone(option.phone);

      if (!/^[1-9]\d{9,14}$/.test(whatsappNumber)) {
        throw new Error("Invalid WhatsApp number");
      }

      // v1 endpoint: the v3 /api/ext/v3/messageTemplates/send path returns 404 on our account.
      const payload: Record<string, unknown> = {
        template_name: option.templateName,
        broadcast_name: option.broadcastName || option.templateName,
        parameters: option.parameters || [],
      };
      if (option.channelNumber) payload.channel_number = option.channelNumber;

      const response = await this.client.post(
        "/api/v1/sendTemplateMessage",
        payload,
        {
          params: { whatsappNumber },
          headers: { "Content-Type": "application/json" },
        }
      );

      if (!response.data?.result) {
        throw new Error(
          `WATI rejected template: ${response.data?.info || JSON.stringify(response.data)}`
        );
      }

      console.log("WATI template sent:", option.templateName, whatsappNumber);
      return response.data;
    } catch (error: any) {
      console.error(
        "WATI template error:",
        error?.response?.data || error?.message || error
      );
      throw error;
    }
  }
}

export default Wati;

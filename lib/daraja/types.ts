export interface DarajaStkPushResponse {
  MerchantRequestID: string;
  CheckoutRequestID: string;
  ResponseCode: string;
  ResponseDescription?: string;
  CustomerMessage?: string;
}

export interface DarajaStkQueryResponse {
  ResultCode: string | number;
  ResultDesc?: string;
  ResponseCode?: string;
  [key: string]: unknown;
}

export interface DarajaCallbackItem {
  Name: string;
  Value?: string | number;
}

export interface DarajaStkCallback {
  MerchantRequestID: string;
  CheckoutRequestID: string;
  ResultCode: number;
  ResultDesc: string;
  CallbackMetadata?: {
    Item?: DarajaCallbackItem[];
  };
}

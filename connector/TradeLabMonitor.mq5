// TradeLab historical deal monitor. This EA never sends trading requests.
#property strict
#property version "0.10"

input string Endpoint = "";
input string ConnectorToken = "";
input datetime HistoryFrom = D'2025.01.01 00:00';
input int PollSeconds = 15;

ulong pending[];
int offset = 0;
bool reconcile = true;
datetime next_reconcile = 0;
long original_login;
string original_server;

string Quote(const string value)
{
   string escaped = "";
   for(int i = 0; i < StringLen(value); i++)
   {
      ushort ch = StringGetCharacter(value, i);
      if(ch == 34 || ch == 92)
         escaped += "\\" + ShortToString(ch);
      else if(ch < 32)
         escaped += StringFormat("\\u%04X", ch);
      else
         escaped += ShortToString(ch);
   }
   return "\"" + escaped + "\"";
}

string DealJson(const ulong ticket)
{
   string row = "{\"deal_ticket\":" + Quote(StringFormat("%I64u", ticket));
   row += ",\"order_ticket\":" + Quote(StringFormat("%I64u", (ulong)HistoryDealGetInteger(ticket, DEAL_ORDER)));
   row += ",\"position_identifier\":" + Quote(StringFormat("%I64u", (ulong)HistoryDealGetInteger(ticket, DEAL_POSITION_ID)));
   row += ",\"broker_time_msc\":" + IntegerToString(HistoryDealGetInteger(ticket, DEAL_TIME_MSC));
   row += ",\"symbol\":" + Quote(HistoryDealGetString(ticket, DEAL_SYMBOL));
   row += ",\"deal_type\":" + IntegerToString(HistoryDealGetInteger(ticket, DEAL_TYPE));
   row += ",\"entry\":" + IntegerToString(HistoryDealGetInteger(ticket, DEAL_ENTRY));
   row += ",\"reason\":" + IntegerToString(HistoryDealGetInteger(ticket, DEAL_REASON));
   row += ",\"price\":" + DoubleToString(HistoryDealGetDouble(ticket, DEAL_PRICE), 12);
   row += ",\"volume\":" + DoubleToString(HistoryDealGetDouble(ticket, DEAL_VOLUME), 8);
   row += ",\"profit\":" + DoubleToString(HistoryDealGetDouble(ticket, DEAL_PROFIT), 8);
   row += ",\"commission\":" + DoubleToString(HistoryDealGetDouble(ticket, DEAL_COMMISSION), 8);
   row += ",\"swap\":" + DoubleToString(HistoryDealGetDouble(ticket, DEAL_SWAP), 8);
   row += ",\"fee\":" + DoubleToString(HistoryDealGetDouble(ticket, DEAL_FEE), 8);
   return row + "}";
}

int OnInit()
{
   if(StringFind(Endpoint, "https://") != 0 || StringLen(ConnectorToken) != 43 || PollSeconds < 5)
   {
      Print("TradeLab requires an HTTPS ingestion endpoint, a connector token and a poll interval of at least 5 seconds.");
      return INIT_PARAMETERS_INCORRECT;
   }
   original_login = AccountInfoInteger(ACCOUNT_LOGIN);
   original_server = AccountInfoString(ACCOUNT_SERVER);
   return EventSetTimer(PollSeconds) ? INIT_SUCCEEDED : INIT_FAILED;
}

void OnDeinit(const int reason)
{
   EventKillTimer();
}

void OnTradeTransaction(const MqlTradeTransaction &trans, const MqlTradeRequest &request, const MqlTradeResult &result)
{
   if(trans.type == TRADE_TRANSACTION_DEAL_ADD)
      reconcile = true;
}

void OnTimer()
{
   if(!TerminalInfoInteger(TERMINAL_CONNECTED) || AccountInfoInteger(ACCOUNT_LOGIN) != original_login ||
      AccountInfoString(ACCOUNT_SERVER) != original_server)
      return;

   datetime now = TimeTradeServer();
   if(now <= 0)
      return;

   if(offset >= ArraySize(pending) && (reconcile || now >= next_reconcile))
   {
      if(!HistorySelect(HistoryFrom, now))
         return;
      int total = HistoryDealsTotal();
      if(ArrayResize(pending, total) != total)
         return;
      for(int i = 0; i < total; i++)
         pending[i] = HistoryDealGetTicket(i);
      offset = 0;
      reconcile = false;
      next_reconcile = now + 3600;
   }

   int end = MathMin(ArraySize(pending), offset + 100);
   string rows = "";
   for(int i = offset; i < end; i++)
   {
      if(!HistoryDealSelect(pending[i]))
      {
         ArrayFree(pending);
         offset = 0;
         reconcile = true;
         return;
      }
      if(i > offset)
         rows += ",";
      rows += DealJson(pending[i]);
   }

   string body = "{\"broker_login\":" + Quote(IntegerToString(original_login)) +
      ",\"broker_server\":" + Quote(original_server) +
      ",\"currency\":" + Quote(AccountInfoString(ACCOUNT_CURRENCY)) +
      ",\"deals\":[" + rows + "]}";
   char payload[], response[];
   string response_headers;
   int copied = StringToCharArray(body, payload, 0, WHOLE_ARRAY, CP_UTF8);
   if(copied <= 1)
      return;
   ArrayResize(payload, copied - 1);
   string headers = "Content-Type: application/json\r\nAuthorization: Bearer " + ConnectorToken + "\r\n";
   int status = WebRequest("POST", Endpoint, headers, 5000, payload, response, response_headers);
   if(status == 200)
      offset = end;
   else
      Print("TradeLab synchronization failed. HTTP status: ", status, ". The batch will be retried.");
}

// EdgeAura read-only MT5 monitor. This EA never submits trading requests.
#property strict
#property version "0.20"

input string Endpoint = "";
input string ConnectorToken = "";
input datetime HistoryFrom = D'2025.01.01 00:00';
input int PollSeconds = 15;
input bool AllowLocalHttp = false;

ulong pending[];
int offset = 0;
bool reconcile = true;
datetime next_reconcile = 0;
long original_login;
string original_server;
long sync_generation = 0;
long scan_id = 0;
bool history_available = false;

string Ticket(const ulong value)
{
   return Quote(StringFormat("%I64u", value));
}

string Level(const double value)
{
   return value == 0.0 ? "null" : DoubleToString(value, 12);
}

string BrokerMillis(const long value)
{
   return value > 0 ? IntegerToString(value) : "null";
}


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
   row += ",\"stop_loss\":" + Level(HistoryDealGetDouble(ticket, DEAL_SL));
   row += ",\"take_profit\":" + Level(HistoryDealGetDouble(ticket, DEAL_TP));
   ulong order_ticket = (ulong)HistoryDealGetInteger(ticket, DEAL_ORDER);
   if(order_ticket > 0 && HistoryOrderSelect(order_ticket))
   {
      row += ",\"order_kind\":" + IntegerToString(HistoryOrderGetInteger(order_ticket, ORDER_TYPE));
      row += ",\"order_placed_msc\":" + BrokerMillis(HistoryOrderGetInteger(order_ticket, ORDER_TIME_SETUP_MSC));
      row += ",\"order_done_msc\":" + BrokerMillis(HistoryOrderGetInteger(order_ticket, ORDER_TIME_DONE_MSC));
   }
   return row + "}";
}

string AccountSnapshot()
{
   string positions = "", orders = "";
   bool positions_complete = PositionsTotal() <= 150;
   bool orders_complete = OrdersTotal() <= 150;
   int position_count = MathMin(PositionsTotal(), 150);
   int order_count = MathMin(OrdersTotal(), 150);
   for(int i = 0; i < position_count; i++)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0)
      {
         positions_complete = false;
         continue;
      }
      if(StringLen(positions) > 0)
         positions += ",";
      positions += "{\"ticket\":" + Ticket(ticket) +
         ",\"identifier\":" + Ticket((ulong)PositionGetInteger(POSITION_IDENTIFIER)) +
         ",\"symbol\":" + Quote(PositionGetString(POSITION_SYMBOL)) +
         ",\"kind\":" + IntegerToString(PositionGetInteger(POSITION_TYPE)) +
         ",\"volume\":" + DoubleToString(PositionGetDouble(POSITION_VOLUME), 8) +
         ",\"opened_msc\":" + IntegerToString(PositionGetInteger(POSITION_TIME_MSC)) +
         ",\"updated_msc\":" + BrokerMillis(PositionGetInteger(POSITION_TIME_UPDATE_MSC)) +
         ",\"entry_price\":" + DoubleToString(PositionGetDouble(POSITION_PRICE_OPEN), 12) +
         ",\"current_price\":" + DoubleToString(PositionGetDouble(POSITION_PRICE_CURRENT), 12) +
         ",\"stop_loss\":" + Level(PositionGetDouble(POSITION_SL)) +
         ",\"take_profit\":" + Level(PositionGetDouble(POSITION_TP)) +
         ",\"profit\":" + DoubleToString(PositionGetDouble(POSITION_PROFIT), 8) +
         ",\"swap\":" + DoubleToString(PositionGetDouble(POSITION_SWAP), 8) + "}";
   }
   for(int i = 0; i < order_count; i++)
   {
      ulong ticket = OrderGetTicket(i);
      if(ticket == 0)
      {
         orders_complete = false;
         continue;
      }
      long kind = OrderGetInteger(ORDER_TYPE);
      if(kind < ORDER_TYPE_BUY_LIMIT || kind > ORDER_TYPE_SELL_STOP_LIMIT)
         continue;
      if(StringLen(orders) > 0)
         orders += ",";
      orders += "{\"ticket\":" + Ticket(ticket) +
         ",\"symbol\":" + Quote(OrderGetString(ORDER_SYMBOL)) +
         ",\"kind\":" + IntegerToString(kind) +
         ",\"volume\":" + DoubleToString(OrderGetDouble(ORDER_VOLUME_CURRENT), 8) +
         ",\"placed_msc\":" + IntegerToString(OrderGetInteger(ORDER_TIME_SETUP_MSC)) +
         ",\"price\":" + DoubleToString(OrderGetDouble(ORDER_PRICE_OPEN), 12) +
         ",\"stop_limit_price\":" + Level(OrderGetDouble(ORDER_PRICE_STOPLIMIT)) +
         ",\"stop_loss\":" + Level(OrderGetDouble(ORDER_SL)) +
         ",\"take_profit\":" + Level(OrderGetDouble(ORDER_TP)) + "}";
   }
   return "{\"balance\":" + DoubleToString(AccountInfoDouble(ACCOUNT_BALANCE), 8) +
      ",\"equity\":" + DoubleToString(AccountInfoDouble(ACCOUNT_EQUITY), 8) +
      ",\"floating\":" + DoubleToString(AccountInfoDouble(ACCOUNT_PROFIT), 8) +
      ",\"positions_complete\":" + (positions_complete ? "true" : "false") +
      ",\"orders_complete\":" + (orders_complete ? "true" : "false") +
      ",\"positions\":[" + positions + "],\"orders\":[" + orders + "]}";
}

long ParseSyncRequest(const string message)
{
   int start = StringFind(message, "\"sync_request\"");
   if(start < 0)
      return sync_generation;
   start = StringFind(message, ":", start) + 1;
   if(start <= 0)
      return sync_generation;
   while(start < StringLen(message) && StringGetCharacter(message, start) <= 32)
      start++;
   int end = start;
   while(end < StringLen(message))
   {
      ushort character = StringGetCharacter(message, end);
      if(character < 48 || character > 57)
         break;
      end++;
   }
   if(end == start)
      return sync_generation;
   return StringToInteger(StringSubstr(message, start, end - start));
}

int OnInit()
{
   bool local = AllowLocalHttp &&
      (StringFind(Endpoint, "http://127.0.0.1:") == 0 || StringFind(Endpoint, "http://localhost:") == 0);
   if((StringFind(Endpoint, "https://") != 0 && !local) || StringLen(ConnectorToken) != 43 || PollSeconds < 5)
   {
      Print("EdgeAura requires an HTTPS ingestion endpoint, a connector token and a poll interval of at least 5 seconds.");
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
   if(trans.type == TRADE_TRANSACTION_DEAL_ADD || trans.type == TRADE_TRANSACTION_DEAL_UPDATE ||
      trans.type == TRADE_TRANSACTION_HISTORY_ADD || trans.type == TRADE_TRANSACTION_HISTORY_UPDATE)
      reconcile = true;
}

void OnTimer()
{
   if(!TerminalInfoInteger(TERMINAL_CONNECTED) || AccountInfoInteger(ACCOUNT_LOGIN) != original_login ||
      AccountInfoString(ACCOUNT_SERVER) != original_server)
   {
      reconcile = true;
      return;
   }

   datetime now = TimeTradeServer();
   if(now <= 0)
      return;

   string history_error = "";
   if(offset >= ArraySize(pending) && (reconcile || now >= next_reconcile))
   {
      history_available = HistorySelect(HistoryFrom, now);
      if(history_available)
      {
         int total = HistoryDealsTotal();
         history_available = (ArrayResize(pending, total) == total);
         if(history_available)
         {
            for(int i = 0; i < total; i++)
               pending[i] = HistoryDealGetTicket(i);
            offset = 0;
            scan_id = (long)TimeLocal() * 1000 + (long)(GetTickCount64() % 1000);
            reconcile = false;
            next_reconcile = now + 3600;
         }
      }
      if(!history_available)
      {
         ArrayFree(pending);
         offset = 0;
         reconcile = true;
         history_error = "The terminal could not read the selected history range.";
      }
   }

   int end = MathMin(ArraySize(pending), offset + 100);
   string rows = "";
   for(int i = offset; i < end; i++)
   {
      if(!HistoryDealSelect(pending[i]))
      {
         ArrayFree(pending);
         offset = 0;
         end = 0;
         rows = "";
         reconcile = true;
         history_error = "The terminal could not select a deal in the history range.";
         break;
      }
      if(i > offset)
         rows += ",";
      rows += DealJson(pending[i]);
   }

   string progress = "{\"generation\":" + IntegerToString(sync_generation) +
      ",\"received\":" + IntegerToString(end) +
      ",\"total\":" + IntegerToString(ArraySize(pending)) +
      ",\"history_from\":" + IntegerToString((long)HistoryFrom) +
      ",\"scan_id\":" + BrokerMillis(scan_id) +
      ",\"error\":" + (history_error == "" ? "null" : Quote(history_error)) + "}";
   string body = "{\"broker_login\":" + Quote(IntegerToString(original_login)) +
      ",\"broker_server\":" + Quote(original_server) +
      ",\"currency\":" + Quote(AccountInfoString(ACCOUNT_CURRENCY)) +
      ",\"deals\":[" + rows + "],\"snapshot\":" + AccountSnapshot() +
      ",\"progress\":" + progress + "}";
   char payload[], response[];
   string response_headers;
   int copied = StringToCharArray(body, payload, 0, WHOLE_ARRAY, CP_UTF8);
   if(copied <= 1)
      return;
   ArrayResize(payload, copied - 1);
   string headers = "Content-Type: application/json\r\nAuthorization: Bearer " + ConnectorToken + "\r\n";
   int status = WebRequest("POST", Endpoint, headers, 5000, payload, response, response_headers);
   if(status == 200)
   {
      offset = end;
      long wanted = ParseSyncRequest(CharArrayToString(response, 0, WHOLE_ARRAY, CP_UTF8));
      if(wanted != sync_generation)
      {
         sync_generation = wanted;
         ArrayFree(pending);
         offset = 0;
         reconcile = true;
      }
   }
   else
   {
      reconcile = true;
      Print("EdgeAura synchronization failed. HTTP status: ", status, ". The batch will be retried.");
   }
}

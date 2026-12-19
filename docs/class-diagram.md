# EV Grid class diagram

Project-defined classes and data contracts are grouped by runtime. `marketplace` and `services` are excluded. Framework classes, route functions, React function components, and generated code are omitted. The C# and Python models map to the same database concepts but are separate classes.

## Python API persistence model

```mermaid
classDiagram
direction LR
namespace Python_API {
  class User {
    +int id
    +string name
    +string email
    +string role
    +uuid supabase_uid
  }
  class UserRole {
    +uuid user_id
    +string role
    +datetime granted_at
  }
  class Vehicle {
    +int id
    +int user_id
    +string make
    +string model
    +int year
    +string connector_type
    +decimal battery_capacity_kwh
  }
  class Station {
    +int id
    +int owner_id
    +string name
    +string type
    +float latitude
    +float longitude
    +decimal price_per_kwh
  }
  class Connector {
    +int id
    +int station_id
    +string connector_type
    +decimal power_kw
    +string status
    +decimal price_per_kwh
  }
  class Booking {
    +int id
    +int user_id
    +int vehicle_id
    +int station_id
    +int connector_id
    +datetime start_time
    +datetime end_time
    +string status
  }
  class ChargingSession {
    +int id
    +int connector_id
    +int booking_id
    +int user_id
    +string status
    +decimal kwh_delivered
    +decimal cost
  }
  class StatusLog {
    +int id
    +int point_id
    +int changed_by_user_id
    +string old_status
    +string new_status
  }
  class AuditLog {
    +int id
    +int actor_id
    +string action
    +string target
  }
  class PlatformSetting {
    +int id
    +string key
    +string value
  }
}
User "1" --> "0..*" Vehicle : owns
User "1" --> "0..*" Station : owns
User "1" --> "0..*" Booking : makes
User "0..1" --> "0..*" ChargingSession : starts
User "0..1" --> "0..*" StatusLog : changes
Vehicle "1" --> "0..*" Booking : used for
Station "1" *-- "0..*" Connector : contains
Station "1" --> "0..*" Booking : receives
Connector "1" --> "0..*" Booking : reserved by
Connector "1" --> "0..*" ChargingSession : runs
Connector "1" *-- "0..*" StatusLog : records
Booking "0..1" --> "0..*" ChargingSession : produces
```

`UserRole` links to the auth user by UUID, while `User.id` is an integer. `AuditLog.actor_id` is an integer without a declared foreign key.

## C# domain and data layer

```mermaid
classDiagram
direction LR
namespace CSharp_Domain {
  class User {
    +int Id
    +string Name
    +string Email
    +string Role
  }
  class Station {
    +int Id
    +int OwnerId
    +string Name
    +StationType Type
    +bool IsActive
    +SetOperatingHours(openTime, closeTime)
    +AddPoint(label, type, powerKw, pricePerKwh) ChargingPoint
  }
  class ChargingPoint {
    +int Id
    +int StationId
    +ConnectorType ConnectorType
    +decimal PowerKw
    +ChargingPointStatus Status
    +ChangeStatus(newStatus, changedByUserId) StatusLog
  }
  class StatusLog {
    +int Id
    +int PointId
    +ChargingPointStatus OldStatus
    +ChargingPointStatus NewStatus
    +int ChangedByUserId
  }
  class DomainException
  class StationType {
    <<enumeration>>
  }
  class ConnectorType {
    <<enumeration>>
  }
  class ChargingPointStatus {
    <<enumeration>>
  }
}
namespace CSharp_Data {
  class AppDbContext
  class AppDbContextFactory
  class UserConfiguration
  class StationConfiguration
  class ChargingPointConfiguration
  class StatusLogConfiguration
  class DevDataSeeder
}
User "1" --> "0..*" Station : owns
Station "1" *-- "0..*" ChargingPoint : connectors
ChargingPoint "1" *-- "0..*" StatusLog : status history
User "0..1" --> "0..*" StatusLog : changed by
Station --> StationType
ChargingPoint --> ConnectorType
ChargingPoint --> ChargingPointStatus
StatusLog --> ChargingPointStatus
AppDbContext --> User
AppDbContext --> Station
AppDbContext --> ChargingPoint
AppDbContext --> StatusLog
AppDbContextFactory --> AppDbContext
UserConfiguration --> User
StationConfiguration --> Station
ChargingPointConfiguration --> ChargingPoint
StatusLogConfiguration --> StatusLog
DevDataSeeder --> AppDbContext
```

## Python gateway and realtime classes

```mermaid
classDiagram
class ConnectionInfo
class ChargerRegistry
class GatewayMessageHandler
class TCPGatewayServer
class ConnectionManager
ChargerRegistry o-- ConnectionInfo
TCPGatewayServer --> ChargerRegistry
TCPGatewayServer --> GatewayMessageHandler
GatewayMessageHandler --> ChargerRegistry
ConnectionManager --> Connector : broadcasts status for
```

## API schemas and frontend contracts

The API also defines these Pydantic classes; arrows show explicit inheritance or nested response shapes. The frontend uses TypeScript interfaces and type aliases rather than a class based domain model.

```mermaid
classDiagram
class VehicleBase
class VehicleCreate
class VehicleUpdate
class VehicleResponse
VehicleBase <|-- VehicleCreate
VehicleBase <|-- VehicleResponse
class BookingCreate
class BookingResponse
class BookingListResponse
class BookingVehicle
class BookingStation
class BookingConnector
BookingListResponse o-- BookingResponse
BookingResponse o-- BookingVehicle
BookingResponse o-- BookingStation
BookingResponse o-- BookingConnector
class ChargingSessionResponse
class ChargingSessionListResponse
class ActiveSessionSummary
class ConnectorLiveResponse
class SessionStopResponse
ChargingSessionListResponse o-- ChargingSessionResponse
ConnectorLiveResponse o-- ActiveSessionSummary
class UserSignup
class UserLogin
class GoogleLogin
class UserProfileUpdate
class UserResponse
class TokenResponse
TokenResponse o-- UserResponse
class PlatformSettingsUpdate
class AdminStationEdit
class StationCreate
class StationUpdate
class ConnectorCreate
class ConnectorUpdate
class ConnectorStatusPatch
class OwnerConnectorResponse
class OwnerStationListItem
class OwnerStationListResponse
class OwnerStationDetailResponse
class OwnerStatusLogResponse
class OwnerBookingItem
class OwnerBookingListResponse
class EarningsTotals
class EarningsTimeSeriesPoint
class StationEarningsBreakdown
class OwnerEarningsResponse
class StationUtilization
class OwnerDashboardResponse
OwnerStationListResponse o-- OwnerStationListItem
OwnerStationDetailResponse o-- OwnerConnectorResponse
OwnerBookingListResponse o-- OwnerBookingItem
OwnerEarningsResponse o-- EarningsTotals
OwnerEarningsResponse o-- EarningsTimeSeriesPoint
OwnerEarningsResponse o-- StationEarningsBreakdown
OwnerDashboardResponse o-- StationUtilization
```

Frontend API contracts are in `frontend/lib/api.ts`, `frontend/lib/api/owner.ts`, and `frontend/lib/api/recommendations.ts`. Their error classes are `ApiError`, `OwnerApiError`, and `RecommendationApiError`, each extending `Error`. UI local types describe component props and view state, so they are not represented as domain classes here.

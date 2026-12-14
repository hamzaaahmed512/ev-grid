import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getLegacyUserId } from '@/lib/supabase/identity';
import { getVerifiedUser } from '@/lib/supabase/verified-user';
import { friendlyDbMessage } from '@/lib/friendly-errors';

const BOOKING_SELECT =
  'id, user_id, vehicle_id, station_id, connector_id, start_time, end_time, status, created_at, vehicle:vehicles(id, nickname, make, model, connector_type), station:stations(id, name, city, address, latitude, longitude), connector:connectors(id, connector_type, max_power_kw, price_per_kwh)';

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const user = await getVerifiedUser(supabase);

    // Guard: Return clean 401 if not authenticated
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const legacyUserId = await getLegacyUserId(supabase, user);
    if (!legacyUserId) {
      return NextResponse.json({ error: 'User profile not provisioned' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const statusFilter = searchParams.get('status');

    let query = supabase
      .from('bookings')
      .select(BOOKING_SELECT)
      .eq('user_id', legacyUserId)
      .order('start_time', { ascending: false });

    if (statusFilter) {
      query = query.eq('status', statusFilter.toUpperCase());
    }

    const { data: bookings, error: dbError } = await query;

    if (dbError) {
      console.error('Error fetching bookings:', dbError);
      return NextResponse.json(
        { error: friendlyDbMessage(dbError) || 'Your bookings couldn’t be loaded. Please try again.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      count: bookings?.length ?? 0,
      bookings: (bookings ?? []).map(booking => {
        const vehicle = Array.isArray(booking.vehicle) ? booking.vehicle[0] : booking.vehicle;
        const station = Array.isArray(booking.station) ? booking.station[0] : booking.station;
        const connector = Array.isArray(booking.connector) ? booking.connector[0] : booking.connector;
        return {
          ...booking,
          duration_minutes: Math.round((new Date(booking.end_time).getTime() - new Date(booking.start_time).getTime()) / 60000),
          vehicle: vehicle ? { ...vehicle, name: vehicle.nickname || `${vehicle.make || ''} ${vehicle.model || ''}`.trim() } : { name: 'Vehicle unavailable' },
          station: station || { id: booking.station_id, name: 'Location no longer listed' },
          connector: connector || { id: booking.connector_id, connector_type: 'No longer listed', max_power_kw: 0 },
        };
      }),
    });
  } catch (err: unknown) {
    console.error('Unexpected error in GET /api/bookings:', err);
    return NextResponse.json(
      { error: 'Internal server error while fetching bookings' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const user = await getVerifiedUser(supabase);

    // Guard: Return clean 401 if not authenticated
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const legacyUserId = await getLegacyUserId(supabase, user);
    if (!legacyUserId) {
      return NextResponse.json({ error: 'User profile not provisioned' }, { status: 401 });
    }

    const origin=request.headers.get('origin');
    if(origin&&origin!==new URL(request.url).origin)return NextResponse.json({error:'Invalid request origin'},{status:403});
    const body = await request.json();
    const { vehicle_id, connector_id, start_time, duration_minutes } = body;

    if (!Number.isSafeInteger(vehicle_id) || vehicle_id<1 || !Number.isSafeInteger(connector_id) || connector_id<1 || typeof start_time!=='string' || !Number.isInteger(duration_minutes) || duration_minutes<1 || duration_minutes>1440) {
      return NextResponse.json(
        { error: 'Missing required fields: vehicle_id, connector_id, start_time, duration_minutes' },
        { status: 400 }
      );
    }

    const startDate = new Date(start_time);
    if (isNaN(startDate.getTime())) {
      return NextResponse.json({ error: 'Invalid start_time format' }, { status: 400 });
    }

    const now = new Date();
    if (startDate <= now) {
      return NextResponse.json({ error: 'start_time must be in the future' }, { status: 400 });
    }

    const endDate = new Date(startDate.getTime() + duration_minutes * 60 * 1000);

    // 1 & 2. Fetch connector and user vehicle concurrently
    const [
      { data: connector, error: connError },
      { data: vehicle, error: vehError },
    ] = await Promise.all([
      supabase
        .from('connectors')
        .select('id, station_id, connector_type')
        .eq('id', connector_id)
        .single(),
      supabase
        .from('vehicles')
        .select('id, connector_type')
        .eq('id', vehicle_id)
        .eq('user_id', legacyUserId)
        .single(),
    ]);

    if (connError || !connector) {
      return NextResponse.json({ error: 'Connector not found' }, { status: 404 });
    }

    if (vehError || !vehicle) {
      return NextResponse.json(
        { error: 'Vehicle not found in your garage or not owned by you' },
        { status: 404 }
      );
    }

    // 3. Connector compatibility check
    if (
      connector.connector_type &&
      vehicle.connector_type &&
      connector.connector_type.toLowerCase().replace(/[\s_-]/g,'') !== vehicle.connector_type.toLowerCase().replace(/[\s_-]/g,'')
    ) {
      return NextResponse.json(
        {
          error: `Connector mismatch: vehicle requires ${vehicle.connector_type}, but connector is ${connector.connector_type}`,
        },
        { status: 400 }
      );
    }

    // 4. Overlap / Exclusion constraint check for slot collision
    const { data: clashingBookings, error: clashError } = await supabase
      .from('bookings')
      .select('id, start_time, end_time')
      .eq('connector_id', connector_id)
      .in('status', ['CONFIRMED','REQUESTED','ACTIVE','IN_PROGRESS'])
      .lt('start_time', endDate.toISOString())
      .gt('end_time', startDate.toISOString());

    if (clashError) {
      console.error('Error verifying booking slot availability:', clashError);
      return NextResponse.json(
        { error: friendlyDbMessage(clashError) || 'We couldn’t check if this time is free. Please try again.' },
        { status: 500 }
      );
    }

    if (clashingBookings && clashingBookings.length > 0) {
      return NextResponse.json(
        { error: 'Connector is already booked for this time slot. Please choose another time.' },
        { status: 409 }
      );
    }

    const preferences=await supabase.rpc('catalog_booking_preferences',{station:connector.station_id});
    if(preferences.error)return NextResponse.json({error:'Booking isn’t available for this charger right now. Please try again shortly.'},{status:503});
    // 5. Insert new reservation
    const { data: newBooking, error: insertError } = await supabase
      .from('bookings')
      .insert({
        user_id: legacyUserId,
        vehicle_id: vehicle.id,
        station_id: connector.station_id,
        connector_id: connector.id,
        start_time: startDate.toISOString(),
        end_time: endDate.toISOString(),
        status: preferences.data?.mode==='manual'?'REQUESTED':'CONFIRMED',
      })
      .select(BOOKING_SELECT)
      .single();

    if (insertError) {
      if (['23P01', '23514', '40001', '40P01'].includes(insertError.code)) {
        return NextResponse.json({ error: 'This time is unavailable because of another reservation or the partner’s schedule. Choose another time and try again.' }, { status: 409 });
      }
      console.error('Error inserting booking:', insertError);
      return NextResponse.json(
        { error: friendlyDbMessage(insertError) || 'Your reservation couldn’t be saved. Please try again.' },
        { status: 500 }
      );
    }

    return NextResponse.json(newBooking, { status: 201 });
  } catch (err: unknown) {
    console.error('Unexpected error in POST /api/bookings:', err);
    return NextResponse.json(
      { error: 'Internal server error while processing booking' },
      { status: 500 }
    );
  }
}
